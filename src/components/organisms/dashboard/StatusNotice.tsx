import { ButtonLink } from "@/components/system/Button";

const NOTICES: Record<string, { tone: "error" | "info"; text: string; action?: { href: string; label: string } }> = {
  past_due: {
    tone: "error",
    text: "Your last payment didn’t go through. Update your payment method to keep work on your account moving.",
    action: { href: "/dashboard/billing", label: "Update payment method" },
  },
  pending: {
    tone: "info",
    text: "Your first payment is still being confirmed. Everything here will be ready as soon as it clears.",
  },
  paused: {
    tone: "info",
    text: "Your subscription is paused. Send us a message when you’re ready to pick things up again.",
    action: { href: "/dashboard/messages", label: "Send a message" },
  },
  cancelled: {
    tone: "info",
    text: "Your subscription has ended. Your updates and messages stay available here.",
    action: { href: "/pricing", label: "View plans" },
  },
};

/** A banner for any status other than active, with the one action that resolves it. */
export function StatusNotice({ status, cancelAtPeriodEnd }: { status: string; cancelAtPeriodEnd: boolean | null }) {
  const notice =
    NOTICES[status] ??
    (status === "active" && cancelAtPeriodEnd
      ? {
          tone: "info" as const,
          text: "Your subscription is set to end at the close of this billing period. You can keep it from the billing page.",
          action: { href: "/dashboard/billing", label: "Manage billing" },
        }
      : null);
  if (!notice) return null;

  return (
    <div
      role={notice.tone === "error" ? "alert" : "status"}
      className={
        notice.tone === "error"
          ? "flex flex-wrap items-center justify-between gap-4 rounded-[2px] border border-signal-error/40 border-l-4 border-l-signal-error bg-paper-raised px-5 py-4"
          : "flex flex-wrap items-center justify-between gap-4 rounded-[2px] border border-line border-l-4 border-l-saffron-500 bg-paper-raised px-5 py-4"
      }
    >
      <p className="max-w-[44rem] text-small text-pretty text-ink">{notice.text}</p>
      {notice.action ? (
        <ButtonLink href={notice.action.href} variant="secondary" arrow="right">
          {notice.action.label}
        </ButtonLink>
      ) : null}
    </div>
  );
}
