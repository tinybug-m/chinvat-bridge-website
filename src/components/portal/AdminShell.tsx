import type { ReactNode } from "react";
import { SiteShell } from "@/components/templates/SiteShell";
import { Container } from "@/components/system/Container";
import { PortalNav } from "@/components/portal/PortalNav";
import type { AdminContext } from "@/lib/admin";
import { getAdminCounts } from "@/lib/portal/admin-data";

/** The admin frame: title row and section tabs with "needs attention" counts. Pages gate access themselves. */
export async function AdminShell({ admin, title, aside, children }: { admin: AdminContext; title: string; aside?: ReactNode; children: ReactNode }) {
  const counts = await getAdminCounts(admin.supabase);
  return (
    <SiteShell>
      <div className="border-b border-line bg-paper-raised">
        <Container className="pt-8 lg:pt-12">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pb-6">
            <div className="min-w-0">
              <p className="text-small font-medium text-ink-muted">Chinvat Bridge · Internal</p>
              <h1 className="mt-2 font-display text-heading font-medium break-words text-ink">{title}</h1>
            </div>
            {aside}
          </div>
          <PortalNav
            label="Admin"
            items={[
              { href: "/admin", label: "Overview", exact: true },
              { href: "/admin/customers", label: "Customers", badge: counts.unreadMessages },
              { href: "/admin/enquiries", label: "Enquiries", badge: counts.newEnquiries, badgeLabel: "new" },
              { href: "/admin/audits", label: "Audits" },
              { href: "/admin/team", label: "Team" },
            ]}
          />
        </Container>
      </div>
      <Container className="pt-8 pb-section lg:pt-10">{children}</Container>
    </SiteShell>
  );
}
