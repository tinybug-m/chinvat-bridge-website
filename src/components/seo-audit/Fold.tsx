import { cn } from "@/lib/utils";

/*
 * A hairline row that opens to show more: the audit page's way of keeping detail one tap away
 * instead of on screen. Native <details>, so it works without JavaScript and crawlers still read it.
 */

export function Chevron({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn("size-4 shrink-0 text-ink-muted transition-transform duration-200 ease-out-quart group-open:rotate-180 motion-reduce:transition-none", className)}>
      <path d="M3.5 6 8 10.5 12.5 6" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function Fold({ title, meta, children, className }: { title: React.ReactNode; meta?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <details className={cn("group border-t border-line", className)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 hover:text-cobalt-700 [&::-webkit-details-marker]:hidden">
        <span className="font-display text-subheading font-medium text-ink">{title}</span>
        <span className="flex items-center gap-3 text-small text-ink-muted">
          {meta}
          <Chevron />
        </span>
      </summary>
      <div className="pb-10">{children}</div>
    </details>
  );
}
