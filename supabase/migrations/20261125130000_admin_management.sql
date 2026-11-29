-- Administrators are managed in the database, from /admin/team (or scripts/db/admins.mjs to create the
-- very first one). Nothing in the environment grants or lists administrators any more.
--
-- public.admin_users stays the single source of truth and stays unwritable by the browser roles; these
-- SECURITY DEFINER functions are the only way a signed-in administrator changes it. Each one re-checks
-- public.is_admin() (admin_users + aal2) itself, so an administrator without MFA, or anyone else, gets
-- an insufficient_privilege error. Every change is recorded in public.admin_audit. Safe to re-run.

create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  action text not null check (action in ('grant', 'revoke')),
  target_id uuid,
  target_email text,
  via text not null default 'admin-ui' check (via in ('admin-ui', 'cli', 'migration'))
);
comment on table public.admin_audit is 'Who added or removed which administrator, and when. Read by administrators; written only by the admin functions and the CLI.';

alter table public.admin_audit enable row level security;
drop policy if exists "Admins read the admin audit" on public.admin_audit;
create policy "Admins read the admin audit" on public.admin_audit
  for select to authenticated using ((select public.is_admin()));
revoke all on table public.admin_audit from anon, authenticated;
grant select on public.admin_audit to authenticated;
grant select, insert on public.admin_audit to service_role;

-- The administrators, with what the team page shows. Administrators only.
create or replace function public.admin_list()
returns table (user_id uuid, email text, added_at timestamptz, added_by text, has_mfa boolean, last_sign_in_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.is_admin()) then
    raise exception 'administrators only' using errcode = '42501';
  end if;
  return query
    select a.user_id, u.email::text, a.created_at, a.created_by,
           exists (select 1 from auth.mfa_factors f where f.user_id = a.user_id and f.status = 'verified'),
           u.last_sign_in_at
      from public.admin_users a
      join auth.users u on u.id = a.user_id
     order by a.created_at;
end;
$$;

-- Makes an existing account an administrator. The account must have proved its inbox (confirmed by
-- an email link or Google, not only by a post-checkout sign-in). Returns 'added', 'already',
-- 'no_account' or 'unproven'. The new administrator still has to set up MFA before anything works.
create or replace function public.admin_grant(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_email text;
  v_user auth.users%rowtype;
begin
  if not (select public.is_admin()) then
    raise exception 'administrators only' using errcode = '42501';
  end if;
  if p_email is null or char_length(btrim(p_email)) not between 3 and 254 then
    return 'no_account';
  end if;

  select * into v_user from auth.users u
   where lower(u.email) = lower(btrim(p_email)) and u.deleted_at is null
   limit 1;
  if not found then
    return 'no_account';
  end if;
  if v_user.email_confirmed_at is null or coalesce(v_user.raw_app_meta_data ->> 'cb_inbox_unproven', 'false') = 'true' then
    return 'unproven';
  end if;
  if exists (select 1 from public.admin_users a where a.user_id = v_user.id) then
    return 'already';
  end if;

  select u.email into v_actor_email from auth.users u where u.id = v_actor;
  insert into public.admin_users (user_id, created_by, note)
  values (v_user.id, coalesce(v_actor_email, 'unknown'), 'added from /admin/team');
  insert into public.admin_audit (actor_id, actor_email, action, target_id, target_email, via)
  values (v_actor, v_actor_email, 'grant', v_user.id, v_user.email, 'admin-ui');
  return 'added';
end;
$$;

-- Removes an administrator. Never yourself (ask another administrator) and never the last one.
-- Returns 'removed', 'not_admin', 'self' or 'last'.
create or replace function public.admin_revoke(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_email text;
  v_target_email text;
begin
  if not (select public.is_admin()) then
    raise exception 'administrators only' using errcode = '42501';
  end if;
  if p_user_id = v_actor then
    return 'self';
  end if;
  -- Serialise concurrent removals so two administrators can't remove each other to zero.
  lock table public.admin_users in share row exclusive mode;
  if not exists (select 1 from public.admin_users a where a.user_id = p_user_id) then
    return 'not_admin';
  end if;
  if (select count(*) from public.admin_users) <= 1 then
    return 'last';
  end if;

  select u.email into v_actor_email from auth.users u where u.id = v_actor;
  select u.email into v_target_email from auth.users u where u.id = p_user_id;
  delete from public.admin_users where user_id = p_user_id;
  insert into public.admin_audit (actor_id, actor_email, action, target_id, target_email, via)
  values (v_actor, v_actor_email, 'revoke', p_user_id, v_target_email, 'admin-ui');
  return 'removed';
end;
$$;

revoke all on function public.admin_list() from public, anon;
revoke all on function public.admin_grant(text) from public, anon;
revoke all on function public.admin_revoke(uuid) from public, anon;
grant execute on function public.admin_list() to authenticated;
grant execute on function public.admin_grant(text) to authenticated;
grant execute on function public.admin_revoke(uuid) to authenticated;

comment on table public.admin_users is
  'Administrators of /admin. Managed from /admin/team (public.admin_grant / admin_revoke) or, for the first administrator, scripts/db/admins.mjs. Read by public.is_admin().';
