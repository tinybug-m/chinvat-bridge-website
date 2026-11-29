import type { ReactNode } from "react";
import { SiteShell } from "@/components/templates/SiteShell";
import { Container } from "@/components/system/Container";
import { Button } from "@/components/system/Button";
import { PortalNav } from "@/components/portal/PortalNav";
import { getPortalContext } from "@/lib/portal/server";
import { CLIENT_STATUS_LABELS } from "@/lib/portal/format";
import { signOut } from "@/actions/auth";

/*
 * The client portal frame: who is signed in, their plan and status, and the section tabs with unread
 * counts. Each page reads the same cached context (src/lib/portal/server.ts), so the layout adds no
 * queries of its own. Signed-out visitors are sent to /login by getPortalContext().
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, customer, plan, unread } = await getPortalContext();
  const name = customer?.company_name || customer?.full_name || user.email || "Your account";

  return (
    <SiteShell>
      <div className="border-b border-line bg-paper-raised">
        <Container className="pt-8 lg:pt-12">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pb-6">
            <div className="min-w-0">
              <p className="text-small font-medium text-ink-muted">Client portal</p>
              <p className="mt-2 font-display text-heading font-medium break-words text-ink">{name}</p>
              {customer ? (
                <p className="mt-1 text-small text-ink-soft">
                  {plan ? `${plan.name} plan` : customer.plan_id} · {CLIENT_STATUS_LABELS[customer.status] ?? customer.status}
                </p>
              ) : null}
            </div>
            <form action={signOut}>
              <Button type="submit" variant="secondary">
                Sign out
              </Button>
            </form>
          </div>
          {customer ? (
            <PortalNav
              label="Client portal"
              items={[
                { href: "/dashboard", label: "Overview", exact: true },
                { href: "/dashboard/messages", label: "Messages", badge: unread.messages },
                { href: "/dashboard/updates", label: "Updates & reports", badge: unread.updates },
                { href: "/dashboard/billing", label: "Billing" },
                { href: "/dashboard/account", label: "Account" },
              ]}
            />
          ) : null}
        </Container>
      </div>
      <Container className="pt-8 pb-section lg:pt-10">{children}</Container>
    </SiteShell>
  );
}
