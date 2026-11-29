-- public.is_admin() also requires (security review, 28 Nov 2026):
-- - an inbox proven by an email link or Google, so the database agrees with requireAdmin() even if an
--   unproven account were ever listed in admin_users;
-- - that the token's own session still exists: an access token outlives its session by up to jwt_expiry,
--   so without this a signed-out, revoked or removed administrator's token kept admin rights against the
--   API until it expired.
--
-- Release with 20261124120000 (MFA), after the administrator has set up TOTP at /admin/mfa: from here
-- on an administrator without MFA, or with an unproven inbox, reads as not an administrator.
-- Rollback: re-run public.is_admin() from 20261124120000 (MFA only) or 20261123120000 (neither).

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1
             from public.admin_users a
             join auth.users u on u.id = a.user_id
            where a.user_id = (select auth.uid())
              and u.email_confirmed_at is not null
              and u.deleted_at is null
              and coalesce(u.raw_app_meta_data ->> 'cb_inbox_unproven', 'false') <> 'true'
              and (u.banned_until is null or u.banned_until < now())
         )
     and exists (
           select 1
             from auth.sessions s
            where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
              and s.user_id = (select auth.uid())
              and (s.not_after is null or s.not_after > now())
         )
     and (select auth.jwt() ->> 'aal') = 'aal2';
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
