import type { Metadata } from "next";
import { needLabel } from "@/components/home/contact/brief";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/portal/AdminShell";
import { MetricGrid } from "@/components/portal/MetricGrid";
import { Panel } from "@/components/portal/Panel";
import { StatusTag } from "@/components/portal/StatusTag";
import { adminFallbackPath, requireAdmin } from "@/lib/admin";
import { getPlans } from "@/data/pricing";
import { getAdminCounts, unreadByCustomer } from "@/lib/portal/admin-data";
import { ADMIN_STATUS_LABELS, ENQUIRY_STATUS_LABELS, formatPounds, formatRelative, priceFromLabel, type EnquiryStatus } from "@/lib/portal/format";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

const LINK = "text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700";

export default async function AdminOverviewPage() {
  const admin = await requireAdmin();
  if (!admin) redirect(await adminFallbackPath());
  const { supabase } = admin;

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const [{ data: customers }, plans, counts, unread, { data: enquiries }, { count: enquiriesThisMonth }, { data: messages }] = await Promise.all([
    supabase.from("customers").select("id, email, company_name, full_name, plan_id, status, created_at"),
    getPlans(),
    getAdminCounts(supabase),
    unreadByCustomer(supabase),
    supabase.from("enquiries").select("id, name, company, need, status, created_at").order("created_at", { ascending: false }).limit(5),
    supabase.from("enquiries").select("id", { count: "exact", head: true }).gte("created_at", monthStart.toISOString()),
    supabase
      .from("customer_messages")
      .select("id, customer_id, body, created_at, read_at")
      .eq("author_kind", "client")
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const all = customers ?? [];
  const byId = new Map(all.map((customer) => [customer.id, customer]));
  const price = new Map(plans.map((plan) => [plan.id, priceFromLabel(plan.priceLabel)]));
  const active = all.filter((customer) => customer.status === "active");
  const revenue = active.reduce((sum, customer) => sum + (price.get(customer.plan_id) ?? 0), 0);
  const attention = all
    .filter((customer) => customer.status === "past_due" || customer.status === "pending" || (unread.get(customer.id) ?? 0) > 0)
    .sort((a, b) => (unread.get(b.id) ?? 0) - (unread.get(a.id) ?? 0));
  const name = (id: string) => {
    const customer = byId.get(id);
    return customer?.company_name || customer?.full_name || customer?.email || "Unknown client";
  };

  return (
    <AdminShell admin={admin} title="Overview">
      <div className="space-y-6 lg:space-y-8">
        <MetricGrid
          columns={3}
          metrics={[
            { label: "Active clients", value: `${active.length} of ${all.length}` },
            { label: "Monthly recurring (list prices)", value: formatPounds(revenue) },
            { label: "Needing attention", value: String(attention.length) },
            { label: "Unread client messages", value: String(counts.unreadMessages) },
            { label: "New enquiries", value: String(counts.newEnquiries) },
            { label: "Enquiries this month", value: String(enquiriesThisMonth ?? 0) },
          ]}
        />

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 lg:gap-8">
          <Panel title="Needs attention" footer={<Link href="/admin/customers" className={LINK}>All customers</Link>}>
            {attention.length === 0 ? (
              <p className="px-5 py-6 text-small text-ink-muted sm:px-6">Nothing waiting on you.</p>
            ) : (
              <ul className="divide-y divide-line">
                {attention.slice(0, 8).map((customer) => {
                  const count = unread.get(customer.id) ?? 0;
                  return (
                    <li key={customer.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6">
                      <Link href={`/admin/customers/${customer.id}`} className={`${LINK} text-small font-medium`}>
                        {name(customer.id)}
                      </Link>
                      <span className="flex flex-wrap gap-2">
                        {count ? <StatusTag tone="active">{`${count} unread`}</StatusTag> : null}
                        {customer.status !== "active" ? (
                          <StatusTag tone="review">{ADMIN_STATUS_LABELS[customer.status] ?? customer.status}</StatusTag>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel title="Recent enquiries" footer={<Link href="/admin/enquiries" className={LINK}>All enquiries</Link>}>
            {!enquiries || enquiries.length === 0 ? (
              <p className="px-5 py-6 text-small text-ink-muted sm:px-6">No enquiries yet. Contact-form messages land here.</p>
            ) : (
              <ul className="divide-y divide-line">
                {enquiries.map((enquiry) => (
                  <li key={enquiry.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6">
                    <div className="min-w-0">
                      <Link href={`/admin/enquiries#enquiry-${enquiry.id}`} className={`${LINK} text-small font-medium`}>
                        {enquiry.name}
                        {enquiry.company ? `, ${enquiry.company}` : ""}
                      </Link>
                      <p className="text-small text-ink-muted">
                        {needLabel(enquiry.need ?? "") || "General"} · {formatRelative(enquiry.created_at)}
                      </p>
                    </div>
                    <StatusTag tone={enquiry.status === "new" ? "active" : enquiry.status === "won" ? "done" : "waiting"}>
                      {ENQUIRY_STATUS_LABELS[enquiry.status as EnquiryStatus] ?? enquiry.status}
                    </StatusTag>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title="Latest client messages">
          {!messages || messages.length === 0 ? (
            <p className="px-5 py-6 text-small text-ink-muted sm:px-6">No client messages yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {messages.map((message) => (
                <li key={message.id} className="px-5 py-3 sm:px-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link href={`/admin/customers/${message.customer_id}#messages`} className={`${LINK} text-small font-medium`}>
                      {name(message.customer_id)}
                    </Link>
                    <span className="text-small text-ink-muted">
                      {formatRelative(message.created_at)}
                      {message.read_at ? "" : " · unread"}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-small break-words text-ink-soft">{message.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </AdminShell>
  );
}
