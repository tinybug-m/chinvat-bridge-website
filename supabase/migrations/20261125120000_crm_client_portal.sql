-- CRM and client portal: two-way messages, internal notes, stored enquiries (leads), richer updates
-- with read tracking, and client-editable contact details.
--
-- Access model (unchanged principle): every browser read and write goes through Row Level Security.
-- Clients reach only their own rows; administrators reach everything through public.is_admin()
-- (admin_users + aal2, migration 20261124120000). Writes that must not widen a table grant (marking
-- items read, a client editing their own contact details) are SECURITY DEFINER functions that check
-- the caller themselves. Additive and safe to re-run.

-- ---------------------------------------------------------------------------------------------
-- 1. Messages between a client and the team.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.customer_messages (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  author_kind text not null check (author_kind in ('client', 'team')),
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
comment on table public.customer_messages is
  'Portal conversation between one client and the team. read_at is set when the other side has read it (public.mark_messages_read).';

create index if not exists customer_messages_customer_idx on public.customer_messages (customer_id, created_at);
create index if not exists customer_messages_unread_idx on public.customer_messages (customer_id, author_kind) where read_at is null;

alter table public.customer_messages enable row level security;

drop policy if exists "Customers read their own messages" on public.customer_messages;
create policy "Customers read their own messages" on public.customer_messages
  for select to authenticated using ((select auth.uid()) = customer_id);

drop policy if exists "Customers write their own messages" on public.customer_messages;
create policy "Customers write their own messages" on public.customer_messages
  for insert to authenticated
  with check ((select auth.uid()) = customer_id and author_kind = 'client' and author_id = (select auth.uid()));

drop policy if exists "Admins read every message" on public.customer_messages;
create policy "Admins read every message" on public.customer_messages
  for select to authenticated using ((select public.is_admin()));

drop policy if exists "Admins write team messages" on public.customer_messages;
create policy "Admins write team messages" on public.customer_messages
  for insert to authenticated
  with check ((select public.is_admin()) and author_kind = 'team' and author_id = (select auth.uid()));

-- Column-level insert: created_at and read_at are always the database's own values.
revoke all on table public.customer_messages from anon, authenticated;
grant select on public.customer_messages to authenticated;
grant insert (customer_id, author_kind, author_id, body) on public.customer_messages to authenticated;
grant select, insert, update, delete on public.customer_messages to service_role;

-- ---------------------------------------------------------------------------------------------
-- 2. Internal notes on a customer: administrators only, never shown to the client.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.customer_notes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
comment on table public.customer_notes is 'Internal CRM notes about a customer. Administrators only; never shown in the client portal.';
create index if not exists customer_notes_customer_idx on public.customer_notes (customer_id, created_at desc);

alter table public.customer_notes enable row level security;
drop policy if exists "Admins manage notes" on public.customer_notes;
create policy "Admins manage notes" on public.customer_notes
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on table public.customer_notes from anon, authenticated;
grant select, delete on public.customer_notes to authenticated;
grant insert (customer_id, author_id, body) on public.customer_notes to authenticated;
grant select, insert, update, delete on public.customer_notes to service_role;

-- ---------------------------------------------------------------------------------------------
-- 3. Enquiries from the contact conversation: the lead pipeline. Written by the server (service
--    role) before the notification email is sent, so a lead survives a mail outage.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  company text check (company is null or char_length(company) <= 160),
  need text check (need is null or char_length(need) <= 80),
  message text not null check (char_length(message) between 1 and 5000),
  journey text check (journey is null or char_length(journey) <= 2000),
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'won', 'lost')),
  notes text check (notes is null or char_length(notes) <= 5000),
  email_delivered boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.enquiries is
  'Contact-form enquiries (leads). Inserted by the server with the service role; administrators move them through status and keep notes.';
create index if not exists enquiries_created_idx on public.enquiries (created_at desc);
create index if not exists enquiries_status_idx on public.enquiries (status, created_at desc);

drop trigger if exists enquiries_set_updated_at on public.enquiries;
create trigger enquiries_set_updated_at before update on public.enquiries
  for each row execute function public.set_updated_at();

alter table public.enquiries enable row level security;
drop policy if exists "Admins read enquiries" on public.enquiries;
create policy "Admins read enquiries" on public.enquiries
  for select to authenticated using ((select public.is_admin()));
drop policy if exists "Admins update enquiries" on public.enquiries;
create policy "Admins update enquiries" on public.enquiries
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on table public.enquiries from anon, authenticated;
grant select on public.enquiries to authenticated;
grant update (status, notes) on public.enquiries to authenticated;
grant select, insert, update, delete on public.enquiries to service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. Updates: a kind, an optional link (e.g. a shared report), and read tracking for the client.
-- ---------------------------------------------------------------------------------------------
alter table public.customer_updates
  add column if not exists kind text not null default 'update',
  add column if not exists link_url text,
  add column if not exists read_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'customer_updates_kind_check' and conrelid = 'public.customer_updates'::regclass) then
    alter table public.customer_updates add constraint customer_updates_kind_check check (kind in ('update', 'report', 'milestone'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'customer_updates_link_url_check' and conrelid = 'public.customer_updates'::regclass) then
    alter table public.customer_updates add constraint customer_updates_link_url_check
      check (link_url is null or (link_url ~ '^https://[^\s]+$' and char_length(link_url) <= 2000));
  end if;
end
$$;

-- The client never writes updates; read_at is set only through public.mark_updates_read().
revoke insert, update on public.customer_updates from authenticated;
grant insert (customer_id, title, body, kind, link_url) on public.customer_updates to authenticated;
grant update (title, body, kind, link_url) on public.customer_updates to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Customers: administrators may correct contact details; clients edit theirs through a function.
-- ---------------------------------------------------------------------------------------------
grant update (status, next_billing_date, practice_lead, full_name, company_name, phone, website, country, target_market)
  on public.customers to authenticated;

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
begin
  if v_uid is null then
    return false;
  end if;
  if char_length(coalesce(p_full_name, '')) > 120 or char_length(coalesce(p_company_name, '')) > 160
     or char_length(coalesce(p_phone, '')) > 40 or char_length(coalesce(p_website, '')) > 255 then
    raise exception 'update_own_customer_profile: value too long' using errcode = '22001';
  end if;
  update public.customers
     set full_name = nullif(btrim(p_full_name), ''),
         company_name = nullif(btrim(p_company_name), ''),
         phone = nullif(btrim(p_phone), ''),
         website = nullif(btrim(p_website), '')
   where id = v_uid;
  return found;
end;
$$;
revoke all on function public.update_own_customer_profile(text, text, text, text) from public, anon;
grant execute on function public.update_own_customer_profile(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. Read tracking. The caller marks what the other side wrote: a client marks team messages and
--    their updates; an administrator marks a client's messages. Returns the number of rows marked.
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
  if (select public.is_admin()) then
    update public.customer_messages set read_at = now()
     where customer_id = p_customer_id and author_kind = 'client' and read_at is null;
    get diagnostics v_count = row_count;
  elsif v_uid = p_customer_id then
    update public.customer_messages set read_at = now()
     where customer_id = v_uid and author_kind = 'team' and read_at is null;
    get diagnostics v_count = row_count;
  end if;
  return v_count;
end;
$$;
revoke all on function public.mark_messages_read(uuid) from public, anon;
grant execute on function public.mark_messages_read(uuid) to authenticated;

create or replace function public.mark_updates_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_count integer := 0;
begin
  if v_uid is null then
    return 0;
  end if;
  update public.customer_updates set read_at = now() where customer_id = v_uid and read_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.mark_updates_read() from public, anon;
grant execute on function public.mark_updates_read() to authenticated;
