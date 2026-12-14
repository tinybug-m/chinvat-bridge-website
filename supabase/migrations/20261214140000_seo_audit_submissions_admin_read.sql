-- Administrators read the SEO audit submissions at /admin/audits, through their own session like
-- every other admin page (public.is_admin(): admin_users + aal2 + proven inbox). Writes stay with
-- the service role.
drop policy if exists "Admins read audit submissions" on public.seo_audit_submissions;
create policy "Admins read audit submissions" on public.seo_audit_submissions
  for select to authenticated using ((select public.is_admin()));

grant select on table public.seo_audit_submissions to authenticated;
