"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export interface PortalNavItem {
  href: string;
  label: string;
  /** Unread count; hidden at zero. */
  badge?: number;
  /** What the badge counts, for screen readers ("unread", "new"). */
  badgeLabel?: string;
  /** Active only on an exact match (the overview), not on every child route. */
  exact?: boolean;
}

/** The portal's section tabs. Scrolls sideways on phones rather than wrapping. */
export function PortalNav({ items, label }: { items: PortalNavItem[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="-mx-gutter overflow-x-auto px-gutter [scrollbar-width:none]">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {items.map((item) => {
          const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex min-h-12 items-center gap-2 px-3 text-small font-medium transition-colors sm:px-4",
                  "after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:bg-transparent sm:after:inset-x-4",
                  active ? "text-ink after:bg-ink" : "text-ink-muted hover:text-ink",
                )}
              >
                {item.label}
                {item.badge ? (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-cobalt-700 px-1.5 text-[0.75rem] leading-5 font-medium text-paper tabular-nums">
                    {item.badge > 99 ? "99+" : item.badge}
                    <span className="sr-only">&nbsp;{item.badgeLabel ?? "unread"}</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
