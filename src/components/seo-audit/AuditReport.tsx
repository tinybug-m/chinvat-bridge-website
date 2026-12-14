"use client";

import { useEffect, useMemo, useState } from "react";
import { recordAudit } from "@/components/site/journey";
import { Button, ButtonLink } from "@/components/system/Button";
import { cn } from "@/lib/utils";
import { CATEGORIES, isScored, scoreLabel } from "@/lib/seo-audit/score";
import type { AuditReport, CategoryKey, CrawlerAccess, Finding, Metric, PerformanceReport, Severity } from "@/lib/seo-audit/types";
import { reportSummary } from "./summary";

/*
 * The audit report, in the site's grammar: hairlines instead of boxes, one display number, cobalt
 * for what is good, saffron for what needs work and the error red for what is broken. Severity is
 * always spelled out in words as well as colour, and says how sure we are: a confirmed problem, a
 * recommendation, a note, or a check we couldn't complete. Each finding links to the methodology.
 */

const METHODOLOGY = "/tools/seo-audit/methodology";

export type PerformanceState = { status: "idle" } | { status: "running" } | { status: "done"; performance: PerformanceReport } | { status: "unavailable"; reason: string };

const SEVERITY: Record<Severity, { label: string; text: string; mark: string }> = {
  fail: { label: "Problem", text: "text-signal-error", mark: "bg-signal-error" },
  warn: { label: "Improve", text: "text-saffron-800", mark: "bg-saffron-500" },
  unverified: { label: "Not checked", text: "text-ink-soft", mark: "bg-transparent ring-1 ring-ink-muted" },
  pass: { label: "Passed", text: "text-signal-success", mark: "bg-signal-success" },
  info: { label: "Note", text: "text-ink-muted", mark: "bg-line-strong" },
};

const tone = (score: number | null) => (score === null ? "text-ink-muted" : score >= 90 ? "text-signal-success" : score >= 50 ? "text-saffron-800" : "text-signal-error");
const stroke = (score: number) => (score >= 90 ? "var(--color-signal-success)" : score >= 50 ? "var(--color-saffron-500)" : "var(--color-signal-error)");

function ScoreRing({ score }: { score: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 120 120" className="size-36 shrink-0 -rotate-90 sm:size-44" aria-hidden>
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--color-line)" strokeWidth="2" />
      <circle
        cx="60"
        cy="60"
        r={r}
        fill="none"
        stroke={stroke(score)}
        strokeWidth="4"
        strokeDasharray={`${(score / 100) * c} ${c}`}
        className="transition-[stroke-dasharray] duration-700 ease-out-quart motion-reduce:transition-none"
      />
    </svg>
  );
}

function SectionTitle({ id, children, aside }: { id: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h2 id={id} className="font-display text-heading font-medium text-balance text-ink">
        {children}
      </h2>
      {aside}
    </div>
  );
}

function FindingRow({ finding }: { finding: Finding }) {
  const s = SEVERITY[finding.severity];
  return (
    <li className="grid grid-cols-[auto_1fr] gap-x-4 border-t border-line py-5 sm:grid-cols-[7rem_1fr]">
      <p className={cn("flex items-center gap-2 self-start pt-1 font-label text-label uppercase", s.text)}>
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", s.mark)} />
        <span>{s.label}</span>
      </p>
      <div className="min-w-0">
        <h4 className="text-body font-medium text-pretty text-ink">{finding.title}</h4>
        <p className="mt-1 max-w-measure text-small text-pretty text-ink-soft">{finding.detail}</p>
        {finding.fix ? (
          <p className="mt-2 max-w-measure text-small text-pretty text-ink">
            <span className="font-medium">What to do: </span>
            {finding.fix}
          </p>
        ) : null}
        <p className="mt-2 text-small print:hidden">
          <a href={`${METHODOLOGY}#check-${finding.id}`} className="text-ink-muted underline decoration-line-strong underline-offset-2 hover:text-cobalt-700">
            How we check this
          </a>
        </p>
        {finding.evidence?.length ? (
          <ul className="mt-3 list-none space-y-1 border-l border-line pl-3">
            {finding.evidence.map((e, i) => (
              <li key={i} className="font-label text-[0.75rem] leading-5 break-all text-ink-muted">
                {e}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}

function SearchPreview({ report }: { report: AuditReport }) {
  const url = new URL(report.finalUrl);
  const crumbs = [url.hostname.replace(/^www\./, ""), ...url.pathname.split("/").filter(Boolean)].join(" › ");
  return (
    <div className="overflow-hidden rounded-[2px] bg-paper-raised p-5 shadow-[inset_0_0_0_1px_var(--color-line)]" aria-label="Search result preview">
      {/* Google's own type and colours, so the truncation matches what searchers see. */}
      <div className="max-w-[600px] font-[Arial,sans-serif]">
        <p className="truncate text-[14px] leading-5 text-[#202124]">{crumbs}</p>
        <p className="mt-1 truncate text-[20px] leading-[26px] text-[#1a0dab]">{report.facts.title || url.hostname}</p>
        <p className="mt-1 line-clamp-2 text-[14px] leading-[22px] text-[#4d5156]">
          {report.facts.description || <span className="italic">No meta description: Google will pick text from the page.</span>}
        </p>
      </div>
    </div>
  );
}

function Facts({ report }: { report: AuditReport }) {
  const f = report.facts;
  const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("en-GB")} KB`;
  const rows: [string, string][] = [
    ["Final address", f.finalUrl],
    ["Status", `${f.status}${f.redirects.length ? `, after ${f.redirects.length} redirect${f.redirects.length > 1 ? "s" : ""}` : ""}`],
    ["Canonical", f.canonical ?? "None"],
    ["Robots directives", f.robots ?? "None (indexable)"],
    ["Language", f.lang ?? "Not declared"],
    ["Main heading", f.h1[0] ?? "None"],
    ["Words", f.wordCount.toLocaleString("en-GB")],
    ["Links", `${f.internalLinks} internal, ${f.externalLinks} external`],
    ["Images", f.images ? `${f.images}, ${f.imagesWithoutAlt} without alt` : "None"],
    ["Structured data", f.structuredDataTypes.join(", ") || "None"],
    ["HTML", `${kb(f.htmlBytes)}${f.compression ? `, ${kb(f.transferBytes)} compressed (${f.compression})` : ", uncompressed"}`],
    ["First byte", `${f.responseMs} ms from our server`],
  ];
  return (
    <dl className="grid grid-cols-1 border-b border-line sm:grid-cols-2 sm:gap-x-6">
      {rows.map(([term, value]) => (
        <div key={term} className="border-t border-line py-3">
          <dt className="text-small text-ink-muted">{term}</dt>
          <dd className="mt-0.5 text-small break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function MetricList({ metrics }: { metrics: Metric[] }) {
  return (
    <dl className="border-b border-line">
      {metrics.map((m) => (
        <div key={m.key} className="flex items-baseline justify-between gap-4 border-t border-line py-3">
          <dt className="text-small text-ink-soft">{m.label}</dt>
          <dd className="flex items-baseline gap-3 text-small">
            <span className="font-medium text-ink tabular-nums">{m.display}</span>
            {m.rating ? <span className={cn("font-label text-label uppercase", m.rating === "good" ? "text-signal-success" : m.rating === "poor" ? "text-signal-error" : "text-saffron-800")}>{m.rating === "average" ? "Needs work" : m.rating}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Performance({ state }: { state: PerformanceState }) {
  if (state.status === "idle") return null;
  if (state.status === "running") {
    return (
      <p role="status" className="mt-6 text-body text-ink-soft">
        Google is loading the page on a simulated phone. This usually takes 20–60 seconds, longer for slow sites; the rest of the report is ready below.
      </p>
    );
  }
  if (state.status === "unavailable") {
    return <p className="mt-6 max-w-measure text-body text-pretty text-ink-soft">Not measured this time: {state.reason} The score is based on the other categories. You can run the page through PageSpeed Insights yourself.</p>;
  }
  const p = state.performance;
  const scores: [string, number | null][] = [
    ["Performance", p.scores.performance],
    ["Accessibility", p.scores.accessibility],
    ["Best practices", p.scores.bestPractices],
    ["SEO", p.scores.seo],
  ];
  return (
    <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-10 lg:grid-cols-2">
      <div>
        <h3 className="text-small font-medium text-ink">Google Lighthouse, mobile</h3>
        <dl className="mt-3 grid grid-cols-2 border-b border-line sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
          {scores.map(([label, value]) => (
            <div key={label} className="border-t border-line py-3">
              <dt className="text-small text-ink-muted">{label}</dt>
              <dd className={cn("font-display text-heading font-medium tabular-nums", tone(value))}>{value ?? "–"}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-8 text-small font-medium text-ink">Lab metrics</h3>
        <div className="mt-3">
          <MetricList metrics={p.lab} />
        </div>
      </div>
      <div>
        <h3 className="text-small font-medium text-ink">Real visitors (Chrome UX Report, 28 days)</h3>
        {p.field ? (
          <>
            <p className="mt-1 text-small text-ink-muted">{p.field.scope === "url" ? "For this page." : "For the whole site: this page alone has too little traffic."}</p>
            <div className="mt-3">
              <MetricList metrics={p.field.metrics} />
            </div>
          </>
        ) : (
          <p className="mt-3 text-small text-pretty text-ink-soft">Not enough Chrome traffic for Google to publish field data yet.</p>
        )}
        {p.opportunities.length ? (
          <>
            <h3 className="mt-8 text-small font-medium text-ink">Biggest speed opportunities</h3>
            <ul className="mt-3 list-none border-b border-line">
              {p.opportunities.map((o) => (
                <li key={o.title} className="flex items-baseline justify-between gap-4 border-t border-line py-3 text-small">
                  <span className="text-ink-soft">{o.title}</span>
                  {o.savings ? <span className="shrink-0 font-medium text-ink tabular-nums">{o.savings}</span> : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}

const ROLES: { role: CrawlerAccess["role"]; title: string; intro: string }[] = [
  { role: "search", title: "Search", intro: "Find pages to show and cite in answers." },
  { role: "user", title: "Fetches when someone asks", intro: "Open a page because a person asked an assistant about it." },
  { role: "training", title: "Model training", intro: "Opting out is a legitimate choice and doesn't remove a site from search." },
];

const ROBOTS: Record<CrawlerAccess["robots"], { label: string; text: string }> = {
  allowed: { label: "Allowed", text: "text-signal-success" },
  none: { label: "Allowed (no robots.txt)", text: "text-signal-success" },
  blocked: { label: "Blocked", text: "text-signal-error" },
  unknown: { label: "Unknown", text: "text-ink-muted" },
};

function CrawlerTable({ crawlers }: { crawlers: CrawlerAccess[] }) {
  return (
    <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-10 lg:grid-cols-3">
      {ROLES.map(({ role, title, intro }) => (
        <div key={role}>
          <h3 className="text-small font-medium text-ink">{title}</h3>
          <p className="mt-1 text-small text-pretty text-ink-muted">{intro}</p>
          <ul className="mt-3 list-none border-b border-line">
            {crawlers
              .filter((c) => c.role === role)
              .map((c) => (
                <li key={c.token} className="border-t border-line py-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <p className="min-w-0 text-small text-ink">
                      <span className="font-medium">{c.provider}</span> <span className="font-label text-[0.75rem] text-ink-muted">{c.token}</span>
                    </p>
                    <p className={cn("shrink-0 font-label text-label uppercase", ROBOTS[c.robots].text)}>{ROBOTS[c.robots].label}</p>
                  </div>
                  <p className="mt-0.5 text-small text-pretty text-ink-soft">{c.purpose}</p>
                  {c.rule && c.robots === "blocked" ? <p className="mt-1 font-label text-[0.75rem] break-all text-ink-muted">{c.rule}</p> : null}
                  {c.note ? <p className="mt-1 text-small text-pretty text-ink-muted">{c.note}</p> : null}
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The closing call to action, shaped by what the audit found. */
function nextStep(report: AuditReport, issues: Finding[]): { title: string; body: string; secondary: { href: string; label: string } } {
  const seo = { href: "/services/seo", label: "See our SEO service" };
  const software = { href: "/services/custom-software", label: "See our software and web work" };
  const has = (id: string, ...severities: Severity[]) => report.findings.some((f) => f.id === id && severities.includes(f.severity));
  if (report.blocked) {
    return {
      title: "Is your bot protection turning away more than bots?",
      body: "We can check how your firewall treats search engines, AI assistants and link previews, and set it up so the ones you want get through without weakening it.",
      secondary: seo,
    };
  }
  if (report.findings.some((f) => f.critical && f.severity === "fail")) {
    return { title: "This page can't appear in search as it is", body: "Something is stopping search engines indexing it. We find what it is across the whole site, fix it, and confirm in Search Console that Google has picked up the change.", secondary: seo };
  }
  if (has("rendering", "warn")) {
    return { title: "Your content waits for JavaScript", body: "Crawlers and AI assistants that don't run JavaScript see an almost empty page. We rebuild pages so their content is in the HTML from the start.", secondary: software };
  }
  if (has("cwv", "fail") || (report.findings.find((f) => f.id === "lighthouse")?.severity === "warn" && has("cwv", "warn"))) {
    return { title: "Speed is costing you visitors", body: "Real visitors are waiting too long for this page. We find what slows it down and fix it in the code and hosting, then measure the difference.", secondary: software };
  }
  if (issues.length > 0) {
    return { title: "Want these fixed properly?", body: "This audit reads one page. Our technical SEO work covers the whole site: crawling every page, fixing what holds it back, and measuring what changes in Search Console.", secondary: seo };
  }
  return { title: "Ready for the next step?", body: "This page is in good shape. A full technical audit covers every page of the site, and what is worth writing next.", secondary: seo };
}

export function AuditReportView({ report, performance }: { report: AuditReport; performance: PerformanceState }) {
  const [showPassed, setShowPassed] = useState(false);
  const [copied, setCopied] = useState(false);
  const finalUrl = new URL(report.finalUrl);
  const host = finalUrl.hostname;
  const issues = report.findings.filter((f) => f.severity === "fail" || f.severity === "warn");
  const topFixes = issues.slice(0, 5);
  const byCategory = useMemo(() => {
    const map = new Map<CategoryKey, Finding[]>();
    for (const f of report.findings) {
      if (!showPassed && f.severity === "pass") continue;
      map.set(f.category, [...(map.get(f.category) ?? []), f]);
    }
    return map;
  }, [report.findings, showPassed]);
  const counts = { fail: 0, warn: 0, pass: 0, unverified: 0 };
  for (const f of report.findings) if (f.severity !== "info") counts[f.severity] += 1;
  const audited = new Date(report.auditedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  const categoryOrder = CATEGORIES.map((c) => c.key);
  const step = nextStep(report, issues);
  const blocked = report.blocked;
  // The overall score waits for Google's speed test: speed is a quarter of it and can cap it, so a
  // number shown before then would be too generous.
  const pending = performance.status === "running";
  const score = pending ? null : report.score;

  // Held in memory for an enquiry sent from this tab (components/site/journey.ts); never stored or sent otherwise.
  useEffect(() => {
    if (pending) return;
    recordAudit({ page: `${finalUrl.hostname}${finalUrl.pathname === "/" ? "" : finalUrl.pathname}`.slice(0, 200), score: report.score, problems: counts.fail });
  }, [pending, report.score, counts.fail, finalUrl.hostname, finalUrl.pathname]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reportSummary(report, window.location.href));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article aria-labelledby="audit-result-title" className="mt-14">
      {/* Score */}
      <section className="grid grid-cols-1 gap-x-6 gap-y-10 border-t border-ink pt-10 lg:grid-cols-12">
        <div className="flex items-center gap-6 sm:gap-8 lg:col-span-5">
          <div className="relative">
            <ScoreRing score={score ?? 0} />
            <p className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={cn("font-display text-title font-medium tabular-nums", tone(score))}>{pending ? "…" : (score ?? "–")}</span>
              <span className="text-small text-ink-muted">{pending ? "scoring" : score === null ? "no score" : "out of 100"}</span>
            </p>
          </div>
          <div className="min-w-0">
            <p className={cn("font-label text-label uppercase", tone(score))}>
              {pending ? "Waiting for Google’s speed test" : score === null ? "Couldn’t read the page" : scoreLabel(score)}
              {performance.status === "unavailable" && score !== null ? " · speed not measured" : ""}
            </p>
            <h2 id="audit-result-title" className="mt-2 font-display text-heading font-medium break-words text-ink">
              {host}
            </h2>
            <p className="mt-2 text-small text-ink-muted">Audited {audited}</p>
            <p className="mt-3 text-small text-ink-soft">
              <span className="text-signal-error">{counts.fail} {counts.fail === 1 ? "problem" : "problems"}</span>, <span className="text-saffron-800">{counts.warn} to improve</span>
              {counts.unverified ? `, ${counts.unverified} not checked` : ""}, {counts.pass} passed
            </p>
          </div>
        </div>
        {blocked ? (
          <div className="lg:col-span-6 lg:col-start-7">
            <p className="max-w-measure text-body text-pretty text-ink-soft">
              {blocked.provider ? `${blocked.provider}'s bot protection` : "The server"} answered instead of the page, so there is nothing fair to score. The site-wide checks we could still make are below.
            </p>
          </div>
        ) : (
          <ul className="list-none border-b border-line lg:col-span-6 lg:col-start-7" aria-label="Scores by category">
            {report.categories
              .filter((c) => isScored(c.key))
              .map((c) => (
                <li key={c.key} className="grid grid-cols-[1fr_auto] items-center gap-x-4 border-t border-line py-2.5">
                  <a href={`#audit-${c.key}`} className="text-small text-ink hover:text-cobalt-700">
                    {c.label}
                  </a>
                  <span className={cn("text-small font-medium tabular-nums", tone(c.score))}>{c.score ?? (c.key === "performance" && performance.status === "running" ? "…" : "–")}</span>
                  <span aria-hidden className="col-span-2 mt-1.5 block h-px bg-line">
                    {c.score !== null ? <span className="block h-px transition-[width] duration-700 ease-out-quart" style={{ width: `${c.score}%`, background: stroke(c.score) }} /> : null}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>

      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 print:hidden">
        <Button variant="secondary" onClick={copy}>
          {copied ? "Copied" : "Copy summary"}
        </Button>
        <Button variant="secondary" onClick={() => window.print()}>
          Save as PDF
        </Button>
        <a href={METHODOLOGY} className="text-small text-ink-soft underline decoration-line-strong underline-offset-2 hover:text-cobalt-700">
          How the audit and score work
        </a>
      </div>

      {blocked ? (
        <section aria-labelledby="audit-blocked" className="mt-section">
          <SectionTitle id="audit-blocked">Why we couldn’t read this page</SectionTitle>
          <div className="mt-4 grid max-w-measure gap-4 text-body text-pretty text-ink-soft">
            <p>
              {blocked.kind === "rate-limited"
                ? "The server rate-limited our request."
                : blocked.kind === "challenge"
                  ? "A bot check (the kind a browser passes and a crawler can’t) answered instead of the page."
                  : "The server refused our request."}{" "}
              That is common, and it doesn’t mean Google is blocked: protection services recognise verified crawlers such as Googlebot and Bingbot by their IP addresses and usually let them through.
            </p>
            <p>It can still matter. AI assistants’ crawlers, link previews on LinkedIn or Slack, and SEO tools may be turned away the same way.</p>
            <p>
              <span className="font-medium text-ink">To see what Google gets:</span> open Google Search Console, inspect the URL and run “Test live URL”. Then check which bots your protection service allows, including the AI crawlers listed below.
            </p>
          </div>
        </section>
      ) : topFixes.length > 0 ? (
        <section aria-labelledby="audit-priorities" className="mt-section">
          <SectionTitle id="audit-priorities">Fix these first</SectionTitle>
          <p className="mt-3 max-w-measure text-body text-pretty text-ink-soft">Confirmed problems first, then the recommendations that count most.</p>
          <ul className="mt-6 list-none border-b border-line">
            {topFixes.map((f) => (
              <FindingRow key={f.id} finding={f} />
            ))}
          </ul>
        </section>
      ) : (
        <section className="mt-section">
          <SectionTitle id="audit-priorities">Nothing to fix</SectionTitle>
          <p className="mt-3 max-w-measure text-body text-ink-soft">Every scored check passed. The notes below are worth a look.</p>
        </section>
      )}

      {blocked ? null : (
        <>
          {/* Preview and facts */}
          <section aria-labelledby="audit-page" className="mt-section grid grid-cols-1 gap-x-6 gap-y-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <SectionTitle id="audit-page">How the page reads</SectionTitle>
              <p className="mt-3 text-body text-pretty text-ink-soft">How a search result for it is likely to look, and what we read from the HTML.</p>
              <div className="mt-6">
                <SearchPreview report={report} />
              </div>
            </div>
            <div className="lg:col-span-6 lg:col-start-7">
              <Facts report={report} />
            </div>
          </section>

          {/* Performance */}
          <section id="audit-performance" aria-labelledby="audit-performance-title" className="mt-section scroll-mt-24">
            <SectionTitle id="audit-performance-title">Speed and Core Web Vitals</SectionTitle>
            <Performance state={performance} />
          </section>
        </>
      )}

      {/* Crawlers */}
      <section id="audit-crawlers" aria-labelledby="audit-crawlers-title" className="mt-section scroll-mt-24">
        <SectionTitle id="audit-crawlers-title">Search engines and AI assistants</SectionTitle>
        <p className="mt-3 max-w-measure text-body text-pretty text-ink-soft">
          What this site’s robots.txt allows each crawler to do with this page. Permission isn’t proof of access: a firewall can still turn a crawler away, and only the crawler itself can see that. Not part of the score.
        </p>
        <CrawlerTable crawlers={report.crawlers} />
      </section>

      {/* All findings */}
      <section aria-labelledby="audit-all" className="mt-section">
        <SectionTitle
          id="audit-all"
          aside={
            <label className="flex cursor-pointer items-center gap-3 text-small text-ink print:hidden">
              <input type="checkbox" checked={showPassed} onChange={(e) => setShowPassed(e.target.checked)} className="size-4 accent-cobalt-700" />
              Show passed checks
            </label>
          }
        >
          Every check
        </SectionTitle>
        {categoryOrder.map((key) => {
          const list = byCategory.get(key);
          const category = report.categories.find((c) => c.key === key);
          if (!list?.length || !category) return null;
          const scored = isScored(key) && !blocked;
          return (
            <section key={key} id={`audit-${key}`} aria-labelledby={`audit-${key}-title`} className="mt-10 scroll-mt-24">
              <div className="flex items-baseline justify-between gap-4">
                <h3 id={`audit-${key}-title`} className="font-display text-subheading font-medium text-ink">
                  {category.label}
                </h3>
                {scored ? <span className={cn("text-small font-medium tabular-nums", tone(category.score))}>{category.score ?? "–"}</span> : <span className="text-small text-ink-muted">Not scored</span>}
              </div>
              <ul className="mt-4 list-none border-b border-line">
                {list.map((f) => (
                  <FindingRow key={f.id} finding={f} />
                ))}
              </ul>
            </section>
          );
        })}
      </section>

      {/* Next step */}
      <section aria-labelledby="audit-next" className="mt-section border-t border-line bg-haze px-6 py-10 sm:px-10 print:hidden">
        <h2 id="audit-next" className="max-w-[26ch] font-display text-heading font-medium text-balance text-ink">
          {step.title}
        </h2>
        <p className="mt-4 max-w-measure text-body text-pretty text-ink-soft">{step.body}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/#contact" size="lg" arrow="right" prefetch={false}>
            Talk to us about it
          </ButtonLink>
          <ButtonLink href={step.secondary.href} size="lg" variant="secondary" prefetch={false}>
            {step.secondary.label}
          </ButtonLink>
        </div>
        <p className="mt-6 max-w-measure text-small text-pretty text-ink-muted">The contact form will mention which page you audited, so you don’t have to explain it again. Nothing is sent until you send it.</p>
      </section>
    </article>
  );
}
