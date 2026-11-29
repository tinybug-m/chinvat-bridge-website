import { MetricGrid } from "@/components/portal/MetricGrid";
import type { PricingPlan } from "@/data/pricing";
import { CLIENT_STATUS_LABELS, renewalLine } from "@/lib/portal/format";
import type { Customer } from "@/lib/portal/server";

/** The customer's engagement facts, from their row and Stripe's last reading of the subscription. */
export function RealEngagementSummary({ customer, plan }: { customer: Customer; plan: PricingPlan | undefined }) {
  const metrics = [
    { label: "Service", value: plan ? `${plan.name} — ${plan.priceLabel}${plan.billingPeriod}` : customer.plan_id },
    { label: "Status", value: CLIENT_STATUS_LABELS[customer.status] ?? customer.status },
    {
      label: "Billing",
      value: renewalLine({
        status: customer.status,
        currentPeriodEnd: customer.stripe_current_period_end,
        cancelAtPeriodEnd: customer.stripe_cancel_at_period_end,
        manual: customer.next_billing_date,
      }),
    },
    { label: "Company", value: customer.company_name ?? "—" },
    { label: "Website", value: customer.website ?? "—" },
    { label: "Practice lead", value: customer.practice_lead ?? "To be assigned" },
  ];

  return (
    <section aria-label="Engagement summary">
      <MetricGrid metrics={metrics} columns={3} />
    </section>
  );
}
