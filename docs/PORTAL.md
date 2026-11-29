# Client portal and CRM

How the signed-in client portal (`/dashboard`) and the admin CRM (`/admin`) work, how to deploy the
database change they need, and how to test them locally.

## What clients get (`/dashboard`)

| Page | What it does | Data |
|---|---|---|
| Overview | Plan, status, renewal date, practice lead; project progress; current sprint; latest updates; last message; a banner when payment failed, is pending, paused or ending | `customers`, `customer_progress_items`, `customer_sprint_items`, `customer_updates`, `customer_messages` |
| Messages | Conversation with the team. "Request a strategy call" pre-fills a request. The team is emailed on every message | `customer_messages` |
| Updates & reports | Everything the team has posted, filterable by kind, with links to shared reports. Unread items are marked "New" | `customer_updates` |
| Billing | Plan and renewal from Stripe's own reading; the last 12 invoices (view, pay, PDF); "Manage billing" opens Stripe's billing portal (card, receipts, cancellation) | Stripe API, `customers.stripe_*` |
| Account | Edit name, company, phone, website; sign out; sign out on all devices; data rights | `update_own_customer_profile()` |

Tab badges count unread team messages and unread updates. Opening the page marks them read.

## What the team gets (`/admin`, MFA required)

- **Overview**: active clients, monthly recurring revenue at list prices, customers needing attention
  (unread messages, past due, awaiting payment), recent enquiries, latest client messages.
- **Customers**: search by company, name or email; filter by status; unread counts and last activity.
- **Customer record**: edit details (status normally follows Stripe; edit only to correct it); reply to
  messages (optionally emailing the client); post updates, reports and milestones with an optional
  https link (optionally emailing the client); progress items (percentages are calculated from the
  steps); sprint items; internal notes the client never sees.
- **Enquiries**: every contact-form message, stored before the notification email is sent, so a lead
  survives a mail outage ("Email not delivered" marks those whose email failed). Move each through
  New → Contacted → Qualified → Won/Lost and keep notes.

- **Team**: who has admin access, whether each has set up their authenticator, add an administrator by
  email, remove one, and a log of every change.

Every form reports success or the reason it failed; deletes ask for confirmation.

## Administrators

Administrators live only in the database (`public.admin_users`); nothing in the environment lists or
grants them.

- **Day to day**: `/admin/team`. Adding calls `public.admin_grant(email)`, removing calls
  `public.admin_revoke(user_id)`. Both re-check that the caller is an administrator with MFA, refuse
  accounts that haven't confirmed their email, never let you remove yourself or the last administrator,
  and write to `public.admin_audit`.
- **The first administrator** (or recovery when nobody can sign in): sign in once at `/login` with the
  address, then `node --env-file=.env.local scripts/db/admins.mjs add you@example.com`. The same script
  has `list` and `remove <email>`, both also audited.
- A new administrator is asked to set up an authenticator app (TOTP) the first time they open `/admin`;
  until then they have no admin access at all.

## Security model

- All reads and writes run under the user's own session; Row Level Security decides. No service-role
  key is used by the portal or admin (only to store enquiries from the public contact form).
- Clients reach only their own rows. They can insert messages as themselves, never as the team, and
  cannot set `read_at` or `created_at`. They edit their contact details only through
  `update_own_customer_profile()`, which cannot touch status, plan or Stripe fields.
- Administrators act through `public.is_admin()`, which requires `admin_users` membership **and** an
  aal2 (TOTP) session. They cannot change Stripe ids.
- Read tracking goes through `mark_messages_read()` / `mark_updates_read()`, which only mark what the
  other side wrote.
- Client notification emails contain a link, never the content.

## Deploying

1. Apply `supabase/migrations/20261125120000_crm_client_portal.sql` and
   `20261125130000_admin_management.sql` to the hosted project (additive and safe to re-run):
   `supabase db push`, or run them in the SQL editor. Existing administrators stay as they are.
2. Stripe: in the Stripe dashboard, save a **Customer portal** configuration (Settings → Billing →
   Customer portal) in live mode, otherwise "Manage billing" reports that billing management isn't
   available. Choose there whether customers may cancel or switch plans.
3. Email: notifications use the existing `GMAIL_USER` / `GMAIL_APP_PASSWORD`; team notifications go
   to `ENQUIRY_TO` (or the contact address).
4. The CSP `form-action` already allows `https://billing.stripe.com`.

## Testing locally

Everything runs against a local Supabase stack, never the hosted project (the helpers refuse
non-loopback URLs).

```sh
supabase start
# Point the app at the local stack (the process env overrides .env.local):
eval "$(supabase status -o env | sed -n 's/^API_URL=/export NEXT_PUBLIC_SUPABASE_URL=/p; s/^ANON_KEY=/export NEXT_PUBLIC_SUPABASE_ANON_KEY=/p; s/^SERVICE_ROLE_KEY=/export SUPABASE_SERVICE_ROLE_KEY=/p')"
export ENQUIRY_DELIVERY=log RATE_LIMIT_TRUST_FORWARDED_FOR=1

node --test tests/db/portal-rls.test.mjs          # RLS with real sessions (clients, admin at aal1/aal2)
pnpm dev                                          # must be on port 3000 (allowed auth redirect)
pnpm exec playwright test tests/e2e/portal.spec.ts --project=desktop
```

The e2e journey signs a client in through the real form and the emailed link (read from Mailpit at
`http://127.0.0.1:54324`), enrols an administrator's authenticator through `/admin/mfa`, and exercises
messages, updates, progress, notes, enquiries and read tracking in both directions. The local auth
config allows two emails an hour, so the spec sends only one.
