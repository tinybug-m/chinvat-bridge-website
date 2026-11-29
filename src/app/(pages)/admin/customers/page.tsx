import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/portal/AdminShell";
import { StatusTag } from "@/components/portal/StatusTag";
import { Button } from "@/components/system/Button";
import { adminFallbackPath, requireAdmin } from "@/lib/admin";
import { getPlans } from "@/data/pricing";
import { lastMessageByCustomer, unreadByCustomer } from "@/lib/portal/admin-data";
import { ADMIN_STATUS_LABELS, CUSTOMER_STATUSES, formatDate, formatRelative } from "@/lib/portal/format";

export const metadata: Metadata = {
  title: "Customers · Admin",
  robots: { index: false, follow: false },
};

const CONTROL =
  "h-11 w-full min-w-0 rounded-[2px] border border-control bg-paper-raised px-3 text-body text-ink placeholder:text-ink-muted hover:border-ink";

interface PageProps {
  searchParams: Promise<{ q?: string; status?: string }>;
}

export default async function AdminCustomersPage({ searchParams }: PageProps) {
  const admin = await requireAdmin();
  if (!admin) redirect(await adminFallbackPath());
  const { supabase } = admin;
  const { q: rawQuery, status: rawStatus } = await searchParams;
  const q = (rawQuery ?? "").trim().slice(0, 100);
  const status = (CUSTOMER_STATUSES as readonly string[]).includes(rawStatus ?? "") ? rawStatus! : "";

  const [{ data: customers, error }, plans, unread, lastMessage] = await Promise.all([
    supabase
      .from("customers")
      .select("id, email, company_name, full_name, plan_id, status, created_at")
      .order("created_at", { ascending: false }),
    getPlans(),
    unreadByCustomer(supabase),
    lastMessageByCustomer(supabase),
  ]);
  if (error) throw new Error("Customers could not be loaded.");

  const needle = q.toLowerCase();
  const rows = (customers ?? []).filter(
    (customer) =>
      (!status || customer.status === status) &&
      (!needle ||
        [customer.email, customer.company_name, customer.full_name].some((value) => value?.toLowerCase().includes(needle))),
  );
  const planName = new Map(plans.map((plan) => [plan.id, plan.name]));

  return (
    <AdminShell admin={admin} title="Customers">
      <form role="search" className="mb-6 grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_14rem_auto]">
        <label className="block">
          <span className="mb-1.5 block text-small font-medium text-ink">Search</span>
          <input type="search" name="q" defaultValue={q} placeholder="Company, name or email" className={CONTROL} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-small font-medium text-ink">Status</span>
          <select name="status" defaultValue={status} className={`${CONTROL} cursor-pointer`}>
            <option value="">All statuses</option>
            {CUSTOMER_STATUSES.map((value) => (
              <option key={value} value={value}>
                {ADMIN_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </form>

      <p className="mb-3 text-small text-ink-muted" role="status">
        {rows.length} of {customers?.length ?? 0} customers
        {q || status ? (
          <>
            {" · "}
            <Link href="/admin/customers" className="text-cobalt-700 underline underline-offset-[0.22em]">
              Clear filters
            </Link>
          </>
        ) : null}
      </p>

      <div className="overflow-x-auto rounded-[2px] border border-line bg-paper-raised">
        <table className="w-full min-w-[48rem] border-collapse text-left">
          <caption className="sr-only">Customers, newest first</caption>
          <thead>
            <tr className="border-b border-line text-small text-ink-muted">
              <th scope="col" className="py-3 pr-4 pl-6 font-medium">Customer</th>
              <th scope="col" className="px-4 py-3 font-medium">Plan</th>
              <th scope="col" className="px-4 py-3 font-medium">Status</th>
              <th scope="col" className="px-4 py-3 font-medium">Messages</th>
              <th scope="col" className="py-3 pr-6 pl-4 font-medium">Since</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-10 text-center text-small text-ink-muted">
                  {customers?.length ? "No customers match those filters." : "No customers yet. They appear here after their first checkout."}
                </td>
              </tr>
            ) : (
              rows.map((customer) => {
                const count = unread.get(customer.id) ?? 0;
                const last = lastMessage.get(customer.id);
                return (
                  <tr key={customer.id} className="align-top transition-colors hover:bg-paper">
                    <td className="py-3 pr-4 pl-6">
                      <Link
                        href={`/admin/customers/${customer.id}`}
                        className="text-small font-medium text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700"
                      >
                        {customer.company_name || customer.full_name || customer.email}
                      </Link>
                      <div className="text-small break-all text-ink-muted">{customer.email}</div>
                    </td>
                    <td className="px-4 py-3 text-small text-ink-soft">{planName.get(customer.plan_id) ?? customer.plan_id}</td>
                    <td className="px-4 py-3">
                      <StatusTag tone={customer.status === "active" ? "done" : customer.status === "past_due" ? "review" : "waiting"}>
                        {ADMIN_STATUS_LABELS[customer.status] ?? customer.status}
                      </StatusTag>
                    </td>
                    <td className="px-4 py-3 text-small text-ink-soft">
                      {count ? <StatusTag tone="active">{`${count} unread`}</StatusTag> : last ? formatRelative(last) : "—"}
                    </td>
                    <td className="py-3 pr-6 pl-4 text-small whitespace-nowrap text-ink-muted">{formatDate(customer.created_at)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
