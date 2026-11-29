import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/system/Button";
import { Panel } from "@/components/portal/Panel";
import { StatusTag } from "@/components/portal/StatusTag";
import { RealEngagementSummary } from "@/components/organisms/dashboard/RealEngagementSummary";
import { RealProjectProgress } from "@/components/organisms/dashboard/RealProjectProgress";
import { RealSprintLog } from "@/components/organisms/dashboard/RealSprintLog";
import { StatusNotice } from "@/components/organisms/dashboard/StatusNotice";
import { getPortalContext } from "@/lib/portal/server";
import { UPDATE_KIND_LABELS, formatDate, formatRelative, type UpdateKind } from "@/lib/portal/format";
import { CONTACT_EMAIL, CONTACT_MAILTO } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Client Dashboard",
  robots: { index: false, follow: false },
};

const LINK = "text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700";

export default async function DashboardPage() {
  const { supabase, customer, plan, unread } = await getPortalContext();

  if (!customer) {
    return (
      <div className="max-w-3xl space-y-6">
        <h1 className="font-display text-heading font-medium text-ink">No subscription on this account yet</h1>
        <p className="text-body text-pretty text-ink-soft">
          You&rsquo;re signed in, but we couldn&rsquo;t find a subscription linked to this email address. If you
          subscribed with a different address, sign out and sign in with that one. If you&rsquo;ve just paid, it can take
          a minute to appear &mdash; refresh this page shortly.
        </p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/pricing" arrow="right">
            View plans
          </ButtonLink>
          <ButtonLink href="/#contact" variant="secondary">
            Talk to us
          </ButtonLink>
        </div>
        <p className="text-small text-ink-muted">
          Questions? Email{" "}
          <a href={CONTACT_MAILTO} className={LINK}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </div>
    );
  }

  const [{ data: updates }, { data: lastMessages }] = await Promise.all([
    supabase
      .from("customer_updates")
      .select("id, title, kind, created_at, read_at")
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("customer_messages")
      .select("id, author_kind, body, created_at")
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);
  const lastMessage = lastMessages?.[0];
  const firstName = customer.full_name?.split(/\s+/)[0];

  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-heading font-medium text-ink">{firstName ? `Welcome back, ${firstName}` : "Overview"}</h1>
        {unread.messages + unread.updates > 0 ? (
          <p className="text-small text-ink-soft" role="status">
            {[
              unread.messages ? `${unread.messages} new message${unread.messages === 1 ? "" : "s"}` : null,
              unread.updates ? `${unread.updates} new update${unread.updates === 1 ? "" : "s"}` : null,
            ]
              .filter(Boolean)
              .join(" and ")}
          </p>
        ) : null}
      </div>

      <StatusNotice status={customer.status} cancelAtPeriodEnd={customer.stripe_cancel_at_period_end} />
      <RealEngagementSummary customer={customer} plan={plan} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="space-y-6 lg:col-span-8 lg:space-y-8">
          <RealProjectProgress customerId={customer.id} plan={plan} />
          <RealSprintLog customerId={customer.id} />
        </div>

        <div className="space-y-6 lg:col-span-4 lg:space-y-8">
          <Panel
            title="Latest updates"
            footer={
              <Link href="/dashboard/updates" className={LINK}>
                All updates and reports
              </Link>
            }
          >
            {!updates || updates.length === 0 ? (
              <p className="px-5 py-6 text-small text-pretty text-ink-muted sm:px-6">
                Your consultant&rsquo;s updates and reports will appear here, and we&rsquo;ll email you when one is posted.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {updates.map((update) => (
                  <li key={update.id} className="px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusTag tone={update.kind === "report" ? "active" : update.kind === "milestone" ? "review" : "waiting"}>
                        {UPDATE_KIND_LABELS[update.kind as UpdateKind] ?? "Update"}
                      </StatusTag>
                      {!update.read_at ? <span className="text-small font-medium text-cobalt-700">New</span> : null}
                    </div>
                    <p className="mt-2 text-small font-medium text-ink">{update.title}</p>
                    <time dateTime={update.created_at} className="text-small text-ink-muted">
                      {formatDate(update.created_at)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Talk to your consultant">
            <div className="space-y-4 px-5 py-5 sm:px-6">
              {lastMessage ? (
                <div className="border-l-2 border-line-strong pl-4">
                  <p className="text-small text-ink-muted">
                    {lastMessage.author_kind === "team" ? "Chinvat Bridge" : "You"} · {formatRelative(lastMessage.created_at)}
                  </p>
                  <p className="mt-1 line-clamp-3 text-small text-pretty break-words text-ink-soft">{lastMessage.body}</p>
                </div>
              ) : (
                <p className="text-small text-pretty text-ink-soft">
                  Questions, feedback or a new idea? Message us here &mdash; replies come back to this portal and by email.
                </p>
              )}
              <div className="flex flex-col gap-3">
                <ButtonLink href="/dashboard/messages" arrow="right">
                  {unread.messages ? `Read ${unread.messages} new message${unread.messages === 1 ? "" : "s"}` : "Open messages"}
                </ButtonLink>
                <ButtonLink href="/dashboard/messages?topic=call" variant="secondary">
                  Request a strategy call
                </ButtonLink>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
