-- The SEO audit tool's saved reports: one per page, shown again for 24 hours instead of visiting the
-- website a second time (src/lib/seo-audit/saved.ts). Rows older than that are never shown, and are
-- deleted when the next audit is saved. Server-only: written and read by the API route (service role).
create table if not exists public.seo_audit_reports (
  -- Host without www, plus the path; never a query string (src/lib/seo-audit/limits.ts pageKey).
  page text primary key check (char_length(page) between 1 and 2400),
  report jsonb not null,
  -- Google's speed data; null when it could not be measured.
  performance jsonb,
  created_at timestamptz not null default now()
);

comment on table public.seo_audit_reports is
  'SEO audit reports kept for 24 hours so a page is not audited again for every visitor. Server-only (service role).';

alter table public.seo_audit_reports enable row level security;
revoke all on table public.seo_audit_reports from anon, authenticated;
grant select, insert, update, delete on table public.seo_audit_reports to service_role;

create index if not exists seo_audit_reports_created_at_idx on public.seo_audit_reports (created_at);
