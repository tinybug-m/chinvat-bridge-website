-- Administrators must have completed TOTP MFA in the current session (JWT aal = 'aal2').
-- public.is_admin() backs every admin RLS policy and requireAdmin(), so redefining it here makes
-- the database enforce MFA on every admin read and write, not just the admin pages. An admin at
-- aal1 (e.g. fresh magic-link sign-in) gets false until they pass the challenge at /admin/mfa.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()))
     and (select auth.jwt() ->> 'aal') = 'aal2';
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
