import type { ReactNode } from "react";

// Pages in the brand's type; `contents` keeps the root body layout intact.
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="contents font-body">
      {children}
    </div>
  );
}
