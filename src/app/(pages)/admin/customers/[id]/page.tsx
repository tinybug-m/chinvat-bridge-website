import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/portal/AdminShell";
import { Panel } from "@/components/portal/Panel";
import { MetricGrid } from "@/components/portal/MetricGrid";
import { StatusTag } from "@/components/portal/StatusTag";
import { MessageThread } from "@/components/portal/MessageThread";
import { MessageComposer } from "@/components/portal/MessageComposer";
import { MarkRead } from "@/components/portal/MarkRead";
import { ActionForm, DeleteButton, SubmitButton } from "@/components/portal/ActionForm";
import { AdminInput, AdminSelect, AdminTextarea, NEW_CARD, RECORD_CARD } from "@/components/portal/AdminFields";
import { adminFallbackPath, requireAdmin } from "@/lib/admin";
import { getPlanById } from "@/data/pricing";
import {
  ADMIN_STATUS_LABELS,
  CUSTOMER_STATUSES,
  SPRINT_STATUSES,
  UPDATE_KINDS,
  UPDATE_KIND_LABELS,
  formatDate,
  formatDateTime,
  renewalLine,
  safeHttpsUrl,
  websiteHref,
  type UpdateKind,
} from "@/lib/portal/format";
import {
  addCustomerNote,
  addCustomerUpdate,
  deleteCustomerNote,
  deleteCustomerUpdate,
  deleteProgressItem,
  deleteSprintItem,
  markCustomerMessagesRead,
  sendTeamMessage,
  updateCustomerDetails,
  upsertProgressItem,
  upsertSprintItem,
} from "@/actions/admin";

export const metadata: Metadata = {
  title: "Customer · Admin",
  robots: { index: false, follow: false },
};

const LINK = "text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700";
const SECTIONS = [
  { id: "details", label: "Details" },
  { id: "messages", label: "Messages" },
  { id: "updates", label: "Updates" },
  { id: "progress", label: "Progress" },
  { id: "sprint", label: "Sprint" },
  { id: "notes", label: "Notes" },
];

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminCustomerPage({ params }: PageProps) {
  const admin = await requireAdmin();
  if (!admin) redirect(await adminFallbackPath());
  const { supabase } = admin;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data: customer } = await supabase.from("customers").select("*").eq("id", id).maybeSingle();
  if (!customer) notFound();

  const [plan, { data: progressItems }, { data: sprintItems }, { data: updates }, { data: messages }, { data: notes }] = await Promise.all([
    getPlanById(customer.plan_id),
    supabase.from("customer_progress_items").select("*").eq("customer_id", id).order("sort_order"),
    supabase.from("customer_sprint_items").select("*").eq("customer_id", id).order("sort_order"),
    supabase.from("customer_updates").select("*").eq("customer_id", id).order("created_at", { ascending: false }),
    supabase.from("customer_messages").select("id, author_kind, body, created_at, read_at").eq("customer_id", id).order("created_at").limit(500),
    supabase.from("customer_notes").select("id, body, created_at").eq("customer_id", id).order("created_at", { ascending: false }),
  ]);

  const name = customer.company_name || customer.full_name || customer.email;
  const unread = (messages ?? []).filter((message) => message.author_kind === "client" && !message.read_at).length;
  const site = websiteHref(customer.website);
  const ref = { customerId: customer.id };

  return (
    <AdminShell
      admin={admin}
      title={name}
      aside={
        <Link href="/admin/customers" className={`${LINK} inline-flex min-h-11 items-center gap-2 text-small`}>
          <span aria-hidden="true">&larr;</span> All customers
        </Link>
      }
    >
      <MarkRead action={markCustomerMessagesRead.bind(null, customer.id)} when={unread > 0} />

      <nav aria-label="Sections" className="mb-6 flex flex-wrap gap-x-5 gap-y-1 text-small">
        {SECTIONS.map((section) => (
          <a key={section.id} href={`#${section.id}`} className={`${LINK} inline-flex min-h-10 items-center`}>
            {section.label}
            {section.id === "messages" && unread ? ` (${unread} unread)` : ""}
          </a>
        ))}
      </nav>

      <div className="max-w-5xl space-y-6 lg:space-y-8 [&>*]:scroll-mt-28">
        <MetricGrid
          columns={3}
          metrics={[
            { label: "Plan", value: plan ? `${plan.name} (${plan.priceLabel}${plan.billingPeriod})` : customer.plan_id },
            { label: "Status", value: ADMIN_STATUS_LABELS[customer.status] ?? customer.status },
            {
              label: "Billing",
              value: renewalLine({
                status: customer.status,
                currentPeriodEnd: customer.stripe_current_period_end,
                cancelAtPeriodEnd: customer.stripe_cancel_at_period_end,
                manual: customer.next_billing_date,
              }),
            },
            { label: "Email", value: customer.email },
            { label: "Client since", value: formatDate(customer.created_at) },
            { label: "Stripe", value: customer.stripe_subscription_status ?? "Not synced" },
          ]}
        />

        <section id="details">
          <Panel title="Details">
            <ActionForm action={updateCustomerDetails} hidden={ref} className="space-y-4 px-5 py-5 sm:px-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <AdminSelect label="Portal status" name="status" defaultValue={customer.status}>
                  {CUSTOMER_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {ADMIN_STATUS_LABELS[value]}
                    </option>
                  ))}
                </AdminSelect>
                <AdminInput label="Practice lead" name="practiceLead" defaultValue={customer.practice_lead ?? ""} maxLength={120} />
                <AdminInput
                  label="Billing note (if Stripe isn't synced)"
                  name="nextBillingDate"
                  defaultValue={customer.next_billing_date ?? ""}
                  placeholder="1st of each month"
                  maxLength={80}
                />
                <AdminInput label="Contact name" name="fullName" defaultValue={customer.full_name ?? ""} maxLength={120} />
                <AdminInput label="Company" name="companyName" defaultValue={customer.company_name ?? ""} maxLength={160} />
                <AdminInput label="Phone" name="phone" defaultValue={customer.phone ?? ""} maxLength={40} />
                <AdminInput label="Website" name="website" defaultValue={customer.website ?? ""} maxLength={255} />
                <AdminInput label="Country" name="country" defaultValue={customer.country ?? ""} maxLength={80} />
                <AdminInput label="Target market" name="targetMarket" defaultValue={customer.target_market ?? ""} maxLength={160} />
              </div>
              {customer.improvements ? (
                <div className="border-l-2 border-line-strong pl-4">
                  <p className="text-small font-medium text-ink">What they want to improve (from checkout)</p>
                  <p className="mt-1 text-small whitespace-pre-line text-ink-soft">{customer.improvements}</p>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-4">
                <SubmitButton>Save details</SubmitButton>
                {site ? (
                  <a href={site} target="_blank" rel="noopener noreferrer" className={`${LINK} text-small`}>
                    Visit website<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : null}
                <a href={`mailto:${customer.email}`} className={`${LINK} text-small`}>
                  Email {customer.full_name?.split(/\s+/)[0] ?? "client"}
                </a>
              </div>
              <p className="text-small text-ink-muted">
                Status normally follows Stripe automatically; change it here only to correct it.
              </p>
            </ActionForm>
          </Panel>
        </section>

        <section id="messages">
          <Panel title="Messages" meta={unread ? <StatusTag tone="active">{`${unread} unread`}</StatusTag> : null}>
            <MessageThread messages={messages ?? []} viewer="team" clientName={name} emptyText="No messages yet. Start the conversation below." />
            <div className="border-t border-line px-5 py-5 sm:px-6">
              <MessageComposer action={sendTeamMessage} hidden={ref} label={`Reply to ${name}`} submitLabel="Send reply" notifyOption />
            </div>
          </Panel>
        </section>

        <section id="updates">
          <Panel title="Updates & reports">
            <div className="space-y-4 px-5 py-5 sm:px-6">
              <ActionForm action={addCustomerUpdate} hidden={ref} resetOnSuccess className={NEW_CARD}>
                <h3 className="text-small font-medium text-ink-soft">Post to the client&rsquo;s portal</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_12rem]">
                  <AdminInput label="Title" name="title" placeholder="November performance report" required maxLength={160} />
                  <AdminSelect label="Kind" name="kind" defaultValue="update">
                    {UPDATE_KINDS.map((value) => (
                      <option key={value} value={value}>
                        {UPDATE_KIND_LABELS[value]}
                      </option>
                    ))}
                  </AdminSelect>
                </div>
                <AdminTextarea label="Body" name="body" rows={4} placeholder="What happened, what it means, what's next…" required maxLength={5000} />
                <AdminInput label="Link (optional, https)" name="linkUrl" type="url" placeholder="https://…" maxLength={2000} />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex min-h-11 items-center gap-2 text-small text-ink-soft">
                    <input type="checkbox" name="notify" defaultChecked className="size-4 accent-ink" />
                    Email the client about it
                  </label>
                  <SubmitButton pendingLabel="Posting…">Post</SubmitButton>
                </div>
              </ActionForm>

              {(updates ?? []).map((update) => {
                const link = safeHttpsUrl(update.link_url);
                return (
                  <div key={update.id} className={`${RECORD_CARD} flex items-start justify-between gap-4 space-y-0`}>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-small text-ink-muted">
                        <StatusTag tone={update.kind === "report" ? "active" : update.kind === "milestone" ? "review" : "waiting"}>
                          {UPDATE_KIND_LABELS[update.kind as UpdateKind] ?? "Update"}
                        </StatusTag>
                        {formatDateTime(update.created_at)} · {update.read_at ? `Read ${formatDate(update.read_at)}` : "Not read yet"}
                      </div>
                      <p className="mt-2 text-body font-medium text-ink">{update.title}</p>
                      <p className="mt-1 text-small whitespace-pre-line text-pretty break-words text-ink-soft">{update.body}</p>
                      {link ? (
                        <a href={link} target="_blank" rel="noopener noreferrer" className={`${LINK} mt-2 inline-block text-small break-all`}>
                          {link}
                        </a>
                      ) : null}
                    </div>
                    <ActionForm action={deleteCustomerUpdate} hidden={{ ...ref, id: update.id }} confirm={`Delete “${update.title}”? The client will no longer see it.`} className="shrink-0 text-right">
                      <DeleteButton label={`Delete update ${update.title}`} />
                    </ActionForm>
                  </div>
                );
              })}
            </div>
          </Panel>
        </section>

        <section id="progress">
          <Panel title="Project progress" footer={<span>Percentages are worked out from the steps.</span>}>
            <div className="space-y-4 px-5 py-5 sm:px-6">
              {(progressItems ?? []).map((item) => (
                <div key={item.id} className={RECORD_CARD}>
                  <ActionForm action={upsertProgressItem} hidden={{ ...ref, id: item.id }} className="space-y-3">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_7rem_7rem_6rem]">
                      <AdminInput label="Label" name="label" defaultValue={item.label} required maxLength={120} fieldClassName="col-span-2 sm:col-span-1" />
                      <AdminInput label="Total steps" type="number" min="1" max="1000" name="totalSteps" defaultValue={item.total_steps} required />
                      <AdminInput label="Completed" type="number" min="0" max="1000" name="completedSteps" defaultValue={item.completed_steps} required />
                      <AdminInput label="Order" type="number" name="sortOrder" defaultValue={item.sort_order} />
                    </div>
                    <AdminInput label="Note" name="note" defaultValue={item.note ?? ""} maxLength={500} />
                    <div className="flex items-center gap-3">
                      <SubmitButton>Save</SubmitButton>
                      <span className="text-small text-ink-muted">Shown as: {item.status_label}, {item.percent_label}</span>
                    </div>
                  </ActionForm>
                  <ActionForm action={deleteProgressItem} hidden={{ ...ref, id: item.id }} confirm={`Delete “${item.label}”?`} className="mt-1 text-right">
                    <DeleteButton label={`Delete progress item ${item.label}`} />
                  </ActionForm>
                </div>
              ))}

              <ActionForm action={upsertProgressItem} hidden={ref} resetOnSuccess className={NEW_CARD}>
                <h3 className="text-small font-medium text-ink-soft">Add a progress item</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_7rem_7rem_6rem]">
                  <AdminInput label="Label" name="label" placeholder="Content assets" required maxLength={120} fieldClassName="col-span-2 sm:col-span-1" />
                  <AdminInput label="Total steps" type="number" min="1" max="1000" name="totalSteps" defaultValue={1} required />
                  <AdminInput label="Completed" type="number" min="0" max="1000" name="completedSteps" defaultValue={0} required />
                  <AdminInput label="Order" type="number" name="sortOrder" defaultValue={(progressItems?.length ?? 0) + 1} />
                </div>
                <AdminInput label="Note" name="note" placeholder="Optional detail shown under the bar" maxLength={500} />
                <SubmitButton variant="secondary" pendingLabel="Adding…">Add item</SubmitButton>
              </ActionForm>
            </div>
          </Panel>
        </section>

        <section id="sprint">
          <Panel title="Current sprint">
            <div className="space-y-4 px-5 py-5 sm:px-6">
              {(sprintItems ?? []).map((item) => (
                <div key={item.id} className={RECORD_CARD}>
                  <ActionForm action={upsertSprintItem} hidden={{ ...ref, id: item.id }} className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <AdminInput label="Title" name="title" defaultValue={item.title} required maxLength={160} />
                      <AdminInput label="Detail" name="detail" defaultValue={item.detail} required maxLength={500} />
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <AdminSelect label="Status" name="status" defaultValue={item.status}>
                        {SPRINT_STATUSES.map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </AdminSelect>
                      <AdminInput label="Date" name="itemDate" defaultValue={item.item_date} placeholder="14 Sep 2026" required maxLength={40} />
                      <AdminInput label="Order" type="number" name="sortOrder" defaultValue={item.sort_order} />
                    </div>
                    <SubmitButton>Save</SubmitButton>
                  </ActionForm>
                  <ActionForm action={deleteSprintItem} hidden={{ ...ref, id: item.id }} confirm={`Delete “${item.title}”?`} className="mt-1 text-right">
                    <DeleteButton label={`Delete sprint item ${item.title}`} />
                  </ActionForm>
                </div>
              ))}

              <ActionForm action={upsertSprintItem} hidden={ref} resetOnSuccess className={NEW_CARD}>
                <h3 className="text-small font-medium text-ink-soft">Add a sprint item</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <AdminInput label="Title" name="title" placeholder="Schema markup" required maxLength={160} />
                  <AdminInput label="Detail" name="detail" placeholder="Structured data for key page templates" required maxLength={500} />
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <AdminSelect label="Status" name="status" defaultValue="Scheduled">
                    {SPRINT_STATUSES.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </AdminSelect>
                  <AdminInput label="Date" name="itemDate" placeholder="14 Sep 2026" required maxLength={40} />
                  <AdminInput label="Order" type="number" name="sortOrder" defaultValue={(sprintItems?.length ?? 0) + 1} />
                </div>
                <SubmitButton variant="secondary" pendingLabel="Adding…">Add item</SubmitButton>
              </ActionForm>
            </div>
          </Panel>
        </section>

        <section id="notes">
          <Panel title="Internal notes" meta={<span className="text-small text-ink-muted">Never shown to the client</span>}>
            <div className="space-y-4 px-5 py-5 sm:px-6">
              <ActionForm action={addCustomerNote} hidden={ref} resetOnSuccess className="space-y-3">
                <AdminTextarea label="Add a note" name="body" rows={3} required maxLength={5000} placeholder="Call notes, context, next steps…" />
                <SubmitButton variant="secondary" pendingLabel="Adding…">Add note</SubmitButton>
              </ActionForm>
              {(notes ?? []).map((note) => (
                <div key={note.id} className={`${RECORD_CARD} flex items-start justify-between gap-4 space-y-0`}>
                  <div className="min-w-0">
                    <p className="text-small text-ink-muted">{formatDateTime(note.created_at)}</p>
                    <p className="mt-1 text-small whitespace-pre-line break-words text-ink">{note.body}</p>
                  </div>
                  <ActionForm action={deleteCustomerNote} hidden={{ ...ref, id: note.id }} confirm="Delete this note?" className="shrink-0">
                    <DeleteButton label="Delete note" />
                  </ActionForm>
                </div>
              ))}
            </div>
          </Panel>
        </section>
      </div>
    </AdminShell>
  );
}
