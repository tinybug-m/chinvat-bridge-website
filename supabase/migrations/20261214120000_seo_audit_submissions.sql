-- Every website submitted to the free SEO audit tool (/tools/seo-audit), so the business keeps a
-- record of who came to it (Vercel's hobby plan keeps runtime logs for one hour only).
-- Written by the API route with the service role; never holds the visitor's IP address.
create table if not exists public.seo_audit_submissions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  url text not null check (char_length(url) between 1 and 2048),
  host text not null check (char_length(host) between 1 and 255),
  final_url text check (final_url is null or char_length(final_url) <= 2048),
  -- completed | blocked | unreachable | failed | limited-visitor | limited-host
  outcome text not null check (char_length(outcome) between 1 and 32),
  score smallint check (score is null or score between 0 and 100),
  detail text check (detail is null or char_length(detail) <= 200),
  duration_ms integer check (duration_ms is null or duration_ms >= 0)
);

comment on table public.seo_audit_submissions is
  'Websites submitted to the SEO audit tool, one row per request. Server-only (service role).';

alter table public.seo_audit_submissions enable row level security;
revoke all on table public.seo_audit_submissions from anon, authenticated;
grant select, insert on table public.seo_audit_submissions to service_role;

create index if not exists seo_audit_submissions_created_at_idx on public.seo_audit_submissions (created_at desc);
create index if not exists seo_audit_submissions_host_idx on public.seo_audit_submissions (host);
