import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/portal/AdminShell";
import { StatusTag } from "@/components/portal/StatusTag";
import { RECORD_CARD } from "@/components/portal/AdminFields";
import { adminFallbackPath, requireAdmin } from "@/lib/admin";
import { TEAM_RUN } from "@/lib/seo-audit/record";
import { formatDateTime } from "@/lib/portal/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Audits · Admin",
  robots: { index: false, follow: false },
};

const LINK = "text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700";

const OUTCOME_LABELS: Record<string, string> = {
  started: "Unfinished",
  completed: "Completed",
  blocked: "Blocked",
  unreachable: "Unreachable",
  failed: "Failed",
  "limited-visitor": "Rate-limited",
  "limited-host": "Rate-limited (site)",
  "limited-pages": "Refused (3 pages a day)",
  saved: "Saved report shown",
  decoy: "Spam: fake result shown",
};

interface Run {
  id: number;
  created_at: string;
  url: string;
  host: string;
  final_url: string | null;
  outcome: string;
  score: number | null;
  detail: string | null;
}

interface Site {
  host: string;
  runs: Run[];
  latest: Run;
  latestScore: number | null;
  firstSeen: string;
}

/** Runs grouped by website, most recently audited first; runs inside a site newest first. */
function groupBySite(runs: Run[]): Site[] {
  const sites = new Map<string, Run[]>();
  for (const run of runs) {
    const host = run.host.replace(/^www\./, "");
    sites.set(host, [...(sites.get(host) ?? []), run]);
  }
  return [...sites].map(([host, siteRuns]) => ({
    host,
    runs: siteRuns,
    latest: siteRuns[0],
    latestScore: siteRuns.find((run) => run.score !== null)?.score ?? null,
    firstSeen: siteRuns[siteRuns.length - 1].created_at,
  }));
}

export default async function AdminAuditsPage() {
  const admin = await requireAdmin();
  if (!admin) redirect(await adminFallbackPath());
  const { data, error } = await admin.supabase
    .from("seo_audit_submissions")
    .select("id, created_at, url, host, final_url, outcome, score, detail")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error("Audits could not be loaded.");
  const runs = data ?? [];
  const sites = groupBySite(runs);

  return (
    <AdminShell admin={admin} title="Audits">
      <p className="mb-6 max-w-3xl text-small text-ink-muted">
        Every website submitted to the free SEO audit tool, grouped by site. {sites.length} {sites.length === 1 ? "site" : "sites"} from{" "}
        {runs.length} {runs.length === 1 ? "run" : "runs"}{runs.length === 1000 ? " (latest 1,000)" : ""}. Visitors&rsquo; addresses are never kept.
      </p>

      {sites.length === 0 ? (
        <p className="text-small text-ink-muted">No audits yet. Websites submitted at /tools/seo-audit appear here.</p>
      ) : (
        <ul className="max-w-5xl space-y-4">
          {sites.map((site) => (
            <li key={site.host} className={cn(RECORD_CARD, "bg-paper-raised")}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-body font-medium break-words text-ink">
                    <a href={site.latest.final_url ?? site.latest.url} target="_blank" rel="noopener noreferrer nofollow" className={LINK}>
                      {site.host}
                    </a>
                  </h2>
                  <p className="text-small text-ink-muted">
                    Last audited {formatDateTime(site.latest.created_at)} · {site.runs.length} {site.runs.length === 1 ? "run" : "runs"}
                    {site.runs.length > 1 ? ` · first ${formatDateTime(site.firstSeen)}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {site.runs.every((run) => run.detail?.startsWith(TEAM_RUN)) ? <StatusTag>Signed-in admin</StatusTag> : null}
                  {site.latestScore !== null ? (
                    <StatusTag tone={site.latestScore >= 90 ? "done" : site.latestScore >= 70 ? "waiting" : "review"}>{`Score ${site.latestScore}`}</StatusTag>
                  ) : (
                    <StatusTag tone="review">No score</StatusTag>
                  )}
                </div>
              </div>
              <details className="text-small text-ink-muted">
                <summary className="cursor-pointer">Runs</summary>
                <ul className="mt-2 space-y-1">
                  {site.runs.map((run) => (
                    <li key={run.id} className="break-words">
                      {formatDateTime(run.created_at)} · {OUTCOME_LABELS[run.outcome] ?? run.outcome}
                      {run.score !== null ? ` · ${run.score}` : ""} · {run.url}
                      {run.detail ? ` · ${run.detail}` : ""}
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
