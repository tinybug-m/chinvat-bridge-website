import type { ReactNode } from "react";

// Inner pages (pricing, insights, legal, auth, checkout, portals): same fonts
// and body scope as the (site) group. Route groups do not change URLs.
export default function InnerPagesLayout({ children }: { children: ReactNode }) {
  return (
    <div className="contents font-body">
      {children}
    </div>
  );
}
