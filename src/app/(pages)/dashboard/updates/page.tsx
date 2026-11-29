import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/portal/Panel";
import { StatusTag } from "@/components/portal/StatusTag";
import { MarkRead } from "@/components/portal/MarkRead";
import { ArrowIcon } from "@/components/system/ArrowIcon";
import { requireCustomer } from "@/lib/portal/server";
import { UPDATE_KINDS, UPDATE_KIND_LABELS, formatDate, safeHttpsUrl, type UpdateKind } from "@/lib/portal/format";
import { markClientUpdatesRead } from "@/actions/portal";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Updates & Reports · Client Portal",
  robots: { index: false, follow: false },
};

const TONE = { report: "active", milestone: "review", update: "waiting" } as const;

export default async function UpdatesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { supabase, customer, unread } = await requireCustomer();
  const { kind: kindParam } = await searchParams;
  const kind = (UPDATE_KINDS as readonly string[]).includes(kindParam ?? "") ? (kindParam as UpdateKind) : null;

  let query = supabase
    .from("customer_updates")
    .select("id, title, body, kind, link_url, created_at, read_at")
    .eq("customer_id", customer.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (kind) query = query.eq("kind", kind);
  const { data: updates, error } = await query;
  if (error) throw new Error("Updates could not be loaded.");

  const filters = [{ value: null, label: "All" }, ...UPDATE_KINDS.map((value) => ({ value, label: `${UPDATE_KIND_LABELS[value]}s` }))];

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-heading font-medium text-ink">Updates &amp; reports</h1>
        <p className="mt-2 max-w-[40rem] text-small text-pretty text-ink-soft">
          Everything your consultant has posted about your account, newest first.
        </p>
      </div>
      <MarkRead action={markClientUpdatesRead} when={unread.updates > 0} />

      <nav aria-label="Filter updates" className="flex flex-wrap gap-2">
        {filters.map((filter) => {
          const active = filter.value === kind;
          return (
            <Link
              key={filter.label}
              href={filter.value ? `/dashboard/updates?kind=${filter.value}` : "/dashboard/updates"}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center rounded-[2px] border px-3 text-small font-medium transition-colors",
                active ? "border-ink bg-ink text-paper" : "border-line-strong text-ink-soft hover:border-ink hover:text-ink",
              )}
            >
              {filter.label}
            </Link>
          );
        })}
      </nav>

      <Panel title={kind ? `${UPDATE_KIND_LABELS[kind]}s` : "All updates"}>
        {!updates || updates.length === 0 ? (
          <p className="px-5 py-8 text-small text-pretty text-ink-muted sm:px-6">
            {kind ? "Nothing of this kind yet." : "No updates yet. We’ll email you when your consultant posts the first one."}
          </p>
        ) : (
          <ol className="divide-y divide-line">
            {updates.map((update) => {
              const link = safeHttpsUrl(update.link_url);
              return (
                <li key={update.id} className="px-5 py-5 sm:px-6">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <StatusTag tone={TONE[update.kind as UpdateKind] ?? "waiting"}>
                      {UPDATE_KIND_LABELS[update.kind as UpdateKind] ?? "Update"}
                    </StatusTag>
                    <time dateTime={update.created_at} className="text-small text-ink-muted">
                      {formatDate(update.created_at)}
                    </time>
                    {!update.read_at ? <span className="text-small font-medium text-cobalt-700">New</span> : null}
                  </div>
                  <h2 className="mt-2 text-body font-medium text-ink">{update.title}</h2>
                  <p className="mt-1 text-small whitespace-pre-line text-pretty break-words text-ink-soft">{update.body}</p>
                  {link ? (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex min-h-11 items-center gap-2 text-small font-medium text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700"
                    >
                      {update.kind === "report" ? "Open the report" : "Open link"}
                      <ArrowIcon direction="up-right" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </Panel>
    </div>
  );
}
