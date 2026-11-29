import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/portal/Panel";
import { MetricGrid } from "@/components/portal/MetricGrid";
import { StatusTag } from "@/components/portal/StatusTag";
import { ActionForm, SubmitButton } from "@/components/portal/ActionForm";
import { StatusNotice } from "@/components/organisms/dashboard/StatusNotice";
import { requireCustomer } from "@/lib/portal/server";
import { listInvoices } from "@/lib/portal/billing";
import { CLIENT_STATUS_LABELS, formatDate, formatMinorUnits, renewalLine, safeHttpsUrl } from "@/lib/portal/format";
import { openBillingPortal } from "@/actions/portal";

export const metadata: Metadata = {
  title: "Billing · Client Portal",
  robots: { index: false, follow: false },
};

const LINK = "text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700";
const INVOICE_STATUS: Record<string, { label: string; tone: "done" | "active" | "review" | "waiting" }> = {
  paid: { label: "Paid", tone: "done" },
  open: { label: "Due", tone: "review" },
  uncollectible: { label: "Unpaid", tone: "review" },
  void: { label: "Void", tone: "waiting" },
};

export default async function BillingPage() {
  const { customer, plan } = await requireCustomer();
  const invoices = customer.stripe_customer_id ? await listInvoices(customer.stripe_customer_id) : [];

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-heading font-medium text-ink">Billing</h1>
        <p className="mt-2 max-w-[40rem] text-small text-pretty text-ink-soft">
          Payments are handled securely by Stripe. We never see or store your card details.
        </p>
      </div>

      <StatusNotice status={customer.status} cancelAtPeriodEnd={customer.stripe_cancel_at_period_end} />

      <MetricGrid
        columns={3}
        metrics={[
          { label: "Plan", value: plan ? `${plan.name} — ${plan.priceLabel}${plan.billingPeriod}` : customer.plan_id },
          { label: "Status", value: CLIENT_STATUS_LABELS[customer.status] ?? customer.status },
          {
            label: "Next payment",
            value: renewalLine({
              status: customer.status,
              currentPeriodEnd: customer.stripe_current_period_end,
              cancelAtPeriodEnd: customer.stripe_cancel_at_period_end,
              manual: customer.next_billing_date,
            }),
          },
        ]}
      />

      <Panel title="Manage your subscription">
        <div className="space-y-4 px-5 py-5 sm:px-6">
          <p className="max-w-[40rem] text-small text-pretty text-ink-soft">
            Update your card, download receipts, change your billing details or cancel. You&rsquo;ll be taken to
            Stripe&rsquo;s secure billing page and brought back here afterwards.
          </p>
          {customer.stripe_customer_id ? (
            <ActionForm action={openBillingPortal} className="space-y-3">
              <SubmitButton pendingLabel="Opening Stripe…">Manage billing</SubmitButton>
            </ActionForm>
          ) : (
            <p className="text-small text-ink">
              There&rsquo;s no billing account linked yet.{" "}
              <Link href="/dashboard/messages" className={LINK}>
                Send us a message
              </Link>{" "}
              and we&rsquo;ll sort it out.
            </p>
          )}
          <p className="text-small text-ink-muted">
            Thinking of changing plan?{" "}
            <Link href="/pricing" className={LINK}>
              Compare plans
            </Link>{" "}
            or{" "}
            <Link href="/dashboard/messages" className={LINK}>
              ask your consultant
            </Link>
            .
          </p>
        </div>
      </Panel>

      <Panel title="Invoices">
        {invoices === null ? (
          <p className="px-5 py-6 text-small text-ink-soft sm:px-6">
            Invoices can&rsquo;t be loaded right now. Use &ldquo;Manage billing&rdquo; above to see them on Stripe.
          </p>
        ) : invoices.length === 0 ? (
          <p className="px-5 py-6 text-small text-ink-muted sm:px-6">No invoices yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-line text-small text-ink-muted">
                  <th scope="col" className="py-3 pr-4 pl-5 font-medium sm:pl-6">Date</th>
                  <th scope="col" className="px-4 py-3 font-medium">Invoice</th>
                  <th scope="col" className="px-4 py-3 font-medium">Amount</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="py-3 pr-5 pl-4 sm:pr-6"><span className="sr-only">Links</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {invoices.map((invoice) => {
                  const status = INVOICE_STATUS[invoice.status ?? ""] ?? { label: invoice.status ?? "—", tone: "waiting" as const };
                  const view = safeHttpsUrl(invoice.hostedUrl);
                  const pdf = safeHttpsUrl(invoice.pdfUrl);
                  return (
                    <tr key={invoice.id}>
                      <td className="py-3 pr-4 pl-5 text-small whitespace-nowrap text-ink sm:pl-6">{formatDate(invoice.created)}</td>
                      <td className="px-4 py-3 text-small text-ink-soft tabular-nums">{invoice.number ?? "—"}</td>
                      <td className="px-4 py-3 text-small text-ink tabular-nums">{formatMinorUnits(invoice.amount, invoice.currency)}</td>
                      <td className="px-4 py-3">
                        <StatusTag tone={status.tone}>{status.label}</StatusTag>
                      </td>
                      <td className="py-3 pr-5 pl-4 text-right text-small whitespace-nowrap sm:pr-6">
                        {view ? (
                          <a href={view} target="_blank" rel="noopener noreferrer" className={LINK}>
                            {invoice.status === "open" ? "Pay" : "View"}
                            <span className="sr-only"> invoice {invoice.number} (opens in a new tab)</span>
                          </a>
                        ) : null}
                        {pdf ? (
                          <a href={pdf} target="_blank" rel="noopener noreferrer" className={`${LINK} ml-4`}>
                            PDF<span className="sr-only"> of invoice {invoice.number}</span>
                          </a>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
