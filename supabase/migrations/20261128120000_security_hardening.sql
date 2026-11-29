-- Security hardening after the 27 Nov 2026 audit. Needs 20261125120000 (portal tables, profile
-- function) and 20261125130000 (admin functions). Safe to re-run, and safe to apply while the site
-- still runs the code before the portal release: it changes no one's access.
--
-- (public.is_admin()'s proven-inbox check is in 20261128130000: like 20261124120000 it changes who is an
--  administrator, so it is released with that step, after the admin has set up MFA.)
-- 1. Adding an administrator ends every existing session and removes any authenticator of that account, so a session opened
--    before the inbox was proven (e.g. by a post-checkout sign-in) cannot carry admin rights.
-- 2. A client writing messages straight through the API meets the same rate limit as the portal.
-- 3. Profile fields a client edits are checked in the database, not only in the Server Action.
-- 4. The anonymous role loses SELECT on the client tables (RLS already returned nothing).
-- 5. mark_messages_read: an administrator who is also a client marks their own thread as a client.

-- ---------------------------------------------------------------------------------------------
-- 1. Session revocation. Deleting auth.sessions removes their refresh tokens (FK cascade), so no
--    session can be renewed; an access token already issued stays valid at most until it expires
--    (jwt_expiry), and the site's server code rejects it sooner (getUser() checks the session).
-- ---------------------------------------------------------------------------------------------
create or replace function public.revoke_user_sessions(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
begin
  if p_user_id is null then
    return 0;
  end if;
  delete from auth.sessions where user_id = p_user_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
comment on function public.revoke_user_sessions(uuid) is
  'Ends every session of one account. Service role (scripts/db/admins.mjs) and public.admin_grant only.';
revoke all on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;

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
  -- The new administrator signs in afresh and sets up MFA from scratch: no session and no
  -- authenticator from before the grant (possibly set up by someone else) keeps working.
  perform public.revoke_user_sessions(v_user.id);
  delete from auth.mfa_factors where user_id = v_user.id;
  return 'added';
end;
$$;
revoke all on function public.admin_grant(text) from public, anon;
grant execute on function public.admin_grant(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. Client messages: the portal's limit (20 per 10 minutes, 100 per day), enforced for every insert.
-- ---------------------------------------------------------------------------------------------
create or replace function public.limit_client_messages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.author_kind <> 'client' then
    return new;
  end if;
  -- One customer's inserts are counted one at a time, so parallel requests cannot all see the same count.
  perform pg_advisory_xact_lock(hashtextextended('customer_messages:' || new.customer_id::text, 0));
  if (select count(*) from public.customer_messages m
       where m.customer_id = new.customer_id and m.author_kind = 'client' and m.created_at > now() - interval '10 minutes') >= 20
     or (select count(*) from public.customer_messages m
       where m.customer_id = new.customer_id and m.author_kind = 'client' and m.created_at > now() - interval '1 day') >= 100 then
    raise exception 'too many messages; try again later' using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_client_messages() from public, anon, authenticated;
drop trigger if exists customer_messages_client_limit on public.customer_messages;
create trigger customer_messages_client_limit before insert on public.customer_messages
  for each row execute function public.limit_client_messages();

-- ---------------------------------------------------------------------------------------------
-- 3. Profile fields a client edits. The same rules as src/lib/portal/validate.ts: a phone of digits and
--    + ( ) . -, and a website with no spaces, no markup and no scheme other than http(s). Deliberately
--    not table constraints: the Stripe webhook stores the checkout's free-text phone and website, and a
--    constraint would make that insert fail and leave a paying customer without an account.
-- ---------------------------------------------------------------------------------------------
create or replace function public.update_own_customer_profile(
  p_full_name text,
  p_company_name text,
  p_phone text,
  p_website text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_phone text := nullif(btrim(p_phone), '');
  v_website text := nullif(btrim(p_website), '');
begin
  if v_uid is null then
    return false;
  end if;
  if char_length(coalesce(p_full_name, '')) > 120 or char_length(coalesce(p_company_name, '')) > 160
     or char_length(coalesce(p_phone, '')) > 40 or char_length(coalesce(p_website, '')) > 255 then
    raise exception 'update_own_customer_profile: value too long' using errcode = '22001';
  end if;
  if v_phone is not null and v_phone !~ '^[+()0-9 .-]{5,40}$' then
    raise exception 'update_own_customer_profile: invalid phone' using errcode = '22023';
  end if;
  if v_website is not null and (v_website ~ '[[:space:][:cntrl:]<>"''`\\]'
     or (v_website ~ '^[A-Za-z][A-Za-z0-9+.-]*:' and v_website !~* '^https?://')) then
    raise exception 'update_own_customer_profile: invalid website' using errcode = '22023';
  end if;
  update public.customers
     set full_name = nullif(btrim(p_full_name), ''),
         company_name = nullif(btrim(p_company_name), ''),
         phone = v_phone,
         website = v_website
   where id = v_uid;
  return found;
end;
$$;
revoke all on function public.update_own_customer_profile(text, text, text, text) from public, anon;
grant execute on function public.update_own_customer_profile(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Anonymous visitors read only the price list. The site reads client tables with the client's
--    own session or the service role, never as anon.
-- ---------------------------------------------------------------------------------------------
revoke all on public.customers, public.customer_updates, public.customer_progress_items, public.customer_sprint_items from anon;
-- MAINTAIN (PostgreSQL 17: VACUUM, ANALYZE, REINDEX...) is never needed by the browser roles.
revoke maintain on public.customers, public.customer_updates, public.customer_progress_items, public.customer_sprint_items, public.plans,
  public.customer_messages, public.customer_notes, public.enquiries, public.admin_audit from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Read tracking: one's own thread is always marked as its client.
-- ---------------------------------------------------------------------------------------------
create or replace function public.mark_messages_read(p_customer_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_count integer := 0;
begin
  if v_uid is null or p_customer_id is null then
    return 0;
  end if;
  if v_uid = p_customer_id then
    update public.customer_messages set read_at = now()
     where customer_id = v_uid and author_kind = 'team' and read_at is null;
    get diagnostics v_count = row_count;
  elsif (select public.is_admin()) then
    update public.customer_messages set read_at = now()
     where customer_id = p_customer_id and author_kind = 'client' and read_at is null;
    get diagnostics v_count = row_count;
  end if;
  return v_count;
end;
$$;
revoke all on function public.mark_messages_read(uuid) from public, anon;
grant execute on function public.mark_messages_read(uuid) to authenticated;
