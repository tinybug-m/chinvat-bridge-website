"use client";

import { useEffect, useMemo, useState } from "react";
import { track } from "@/components/site/Analytics";
import { recordAudit } from "@/components/site/journey";
import { ButtonLink } from "@/components/system/Button";
import { Chevron, Fold } from "./Fold";
import { cn } from "@/lib/utils";
import { CATEGORIES, isScored, listTitles, verdict } from "@/lib/seo-audit/score";
import type { AuditReport, CategoryKey, CrawlerAccess, Finding, GoogleCheck, Metric, PerformanceReport, Severity } from "@/lib/seo-audit/types";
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

function ScoreRing({ score, muted }: { score: number; muted?: boolean }) {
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
        stroke={muted ? "var(--color-line-strong)" : stroke(score)}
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

/** A problem or recommendation outside the score (sharing, AI access, advice) says so, so it can't seem to contradict it. */
const isCounted = (f: Finding) => f.weight > 0 && isScored(f.category);

function FindingRow({ finding }: { finding: Finding }) {
  const s = SEVERITY[finding.severity];
  const label = (finding.severity === "fail" || finding.severity === "warn") && !isCounted(finding) ? `${s.label} · not scored` : s.label;
  return (
    <li className="border-t border-line">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-4 py-4 hover:text-cobalt-700 [&::-webkit-details-marker]:hidden">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", s.mark)} />
          <span className="min-w-0 flex-1 text-body text-pretty text-ink">{finding.title}</span>
          <span className={cn("hidden shrink-0 font-label text-label uppercase sm:inline", s.text)}>{label}</span>
          <span className="sr-only sm:hidden">{label}</span>
          <Chevron />
        </summary>
        <div className="max-w-measure pb-5 pl-6 text-small text-pretty">
          <p className="text-ink-soft">{finding.detail}</p>
          {finding.fix ? (
            <p className="mt-2 text-ink">
              <span className="font-medium">Fix: </span>
              {finding.fix}
            </p>
          ) : null}
          {finding.evidence?.length ? (
            <ul className="mt-3 list-none space-y-1 border-l border-line pl-3">
              {finding.evidence.map((e, i) => (
                <li key={i} className="font-label text-[0.75rem] leading-5 break-all text-ink-muted">
                  {e}
                </li>
              ))}
            </ul>
          ) : null}
          <a href={`${METHODOLOGY}#check-${finding.id}`} className="mt-3 inline-block text-ink-muted underline decoration-line-strong underline-offset-2 hover:text-cobalt-700 print:hidden">
            How we check this
          </a>
        </div>
      </details>
    </li>
  );
}

function SearchPreview({ report }: { report: AuditReport }) {
  const url = new URL(report.finalUrl);
  const crumbs = [url.hostname.replace(/^www\./, ""), ...url.pathname.split("/").filter(Boolean)].join(" › ");
  return (
    <div className="overflow-hidden rounded-[2px] bg-paper-raised p-5 dark:bg-[#202124] shadow-[inset_0_0_0_1px_var(--color-line)]" aria-label="Search result preview">
      {/* Google's own type and colours (light and dark), so the truncation matches what searchers see. */}
      <div className="max-w-[600px] font-[Arial,sans-serif]">
        <p className="truncate text-[14px] leading-5 text-[#202124] dark:text-[#dadce0]">{crumbs}</p>
        <p className="mt-1 truncate text-[20px] leading-[26px] text-[#1a0dab] dark:text-[#99c3ff]">{report.facts.title || url.hostname}</p>
        <p className="mt-1 line-clamp-2 text-[14px] leading-[22px] text-[#4d5156] dark:text-[#bdc1c6]">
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

const LIGHTHOUSE = (p: PerformanceReport): [string, number | null][] => [
  ["Performance", p.scores.performance],
  ["Accessibility", p.scores.accessibility],
  ["Best practices", p.scores.bestPractices],
  ["SEO", p.scores.seo],
];

/** Google Lighthouse's four scores, right under the overall score. */
function LighthouseStrip({ state, onRetry }: { state: PerformanceState; onRetry?: () => void }) {
  if (state.status === "idle") return null;
  if (state.status === "running") {
    return (
      <p role="status" className="mt-8 flex items-center gap-3 text-small text-ink-soft">
        <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-line-strong border-t-cobalt-700 motion-reduce:animate-pulse" />
        First results are in. Google’s speed test is still running, and the score follows it.
      </p>
    );
  }
  if (state.status === "unavailable") {
    return (
      <p className="mt-8 text-small text-ink-soft">
        Google Lighthouse didn’t finish: {state.reason}{" "}
        {onRetry ? (
          <button type="button" onClick={onRetry} className="text-ink underline decoration-line-strong underline-offset-2 hover:text-cobalt-700">
            Try again
          </button>
        ) : null}
      </p>
    );
  }
  if (state.performance.labBlocked) {
    return (
      <p className="mt-8 max-w-measure text-small text-pretty text-ink-soft">
        Google Lighthouse met the same bot protection, so it has no lab scores. Real visitors’ speed from Chrome is under Speed details.
      </p>
    );
  }
  return (
    <div className="mt-8">
      <p className="font-label text-label text-ink-muted uppercase">Google Lighthouse · mobile</p>
      <dl className="mt-2 grid grid-cols-2 border-b border-line sm:grid-cols-4">
        {LIGHTHOUSE(state.performance).map(([label, value]) => (
          <div key={label} className="border-t border-line py-3">
            <dt className="text-small text-ink-muted">{label}</dt>
            <dd className={cn("font-display text-heading font-medium tabular-nums", tone(value))}>{value ?? "–"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** What Google's test says about a page our checker couldn't open: every check, passed or not. */
function GoogleChecks({ checks }: { checks: GoogleCheck[] }) {
  return (
    <ul className="mt-6 grid list-none grid-cols-1 border-b border-line lg:grid-cols-2 lg:gap-x-6">
      {checks.map((c) => {
        const s = SEVERITY[c.passed ? "pass" : "warn"];
        return (
          <li key={c.id} className="flex items-center gap-4 border-t border-line py-4">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", s.mark)} />
            <span className="min-w-0 flex-1 text-body text-pretty text-ink">{c.title}</span>
            <span className={cn("shrink-0 font-label text-label uppercase", s.text)}>{s.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

function SpeedDetails({ performance: p }: { performance: PerformanceReport }) {
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-10 lg:grid-cols-2">
      <div>
        <h3 className="text-small font-medium text-ink">Lab metrics</h3>
        {p.labBlocked ? (
          <p className="mt-3 text-small text-ink-soft">Google’s lab test met the site’s bot protection, so it measured nothing.</p>
        ) : (
          <div className="mt-3">
            <MetricList metrics={p.lab} />
          </div>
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
      <div>
        <h3 className="text-small font-medium text-ink">Real visitors, last 28 days{p.field?.scope === "origin" ? " (whole site)" : ""}</h3>
        {p.field ? (
          <div className="mt-3">
            <MetricList metrics={p.field.metrics} />
          </div>
        ) : (
          <p className="mt-3 text-small text-ink-soft">Not enough Chrome traffic for Google to publish this yet.</p>
        )}
      </div>
    </div>
  );
}

const ROLES: { role: CrawlerAccess["role"]; title: string }[] = [
  { role: "search", title: "Search" },
  { role: "user", title: "When someone asks" },
  { role: "training", title: "Model training" },
];

const ROBOTS: Record<CrawlerAccess["robots"], { label: string; text: string }> = {
  allowed: { label: "Allowed", text: "text-signal-success" },
  none: { label: "Allowed (no robots.txt)", text: "text-signal-success" },
  blocked: { label: "Blocked", text: "text-signal-error" },
  unknown: { label: "Unknown", text: "text-ink-muted" },
};

function CrawlerTable({ crawlers }: { crawlers: CrawlerAccess[] }) {
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-10 lg:grid-cols-3">
      {ROLES.map(({ role, title }) => (
        <div key={role}>
          <h3 className="text-small font-medium text-ink">{title}</h3>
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
  if (report.blocked?.kind === "unavailable") {
    return { title: "Is your site often unavailable?", body: "If visitors and search engines meet this too, it costs both. We find out why the server is struggling and fix the hosting or the code.", secondary: software };
  }
  if (report.blocked && report.blocked.kind !== "disallowed") {
    return {
      title: "Is your bot protection turning away more than bots?",
      body: "We set it up so search engines and AI assistants get through, without weakening it.",
      secondary: seo,
    };
  }
  if (report.findings.some((f) => f.critical && f.severity === "fail")) {
    return { title: "Google can't read or index this page as it is", body: "We find what blocks it, fix it, and confirm it in Search Console.", secondary: seo };
  }
  if (has("certificate", "fail")) {
    return { title: "Your security certificate is about to lapse", body: "When it does, browsers show visitors a full-page warning instead of your site. We renew it, find out why automatic renewal stopped, and make sure it can't happen again.", secondary: software };
  }
  if (has("viewport", "fail")) {
    return { title: "Your site isn't built for phones", body: "Most visitors, and Google itself, now read your site on a phone, where this page shows as a shrunken desktop page. We rebuild sites to work on every screen, keeping your addresses and rankings intact.", secondary: software };
  }
  if (has("placeholder-text", "fail") || (has("copyright-year", "info") && report.findings.filter((f) => f.severity === "fail").length >= 2)) {
    return { title: "Your site looks unfinished to the people it should win", body: "Template text and dated details tell visitors the business behind the site isn't paying attention. We refresh the content and structure so the site earns trust, and search engines get something worth ranking.", secondary: software };
  }
  if (has("titles-unique", "fail")) {
    return { title: "Your pages are competing with each other", body: "Most of the pages we read share one title, so Google can't tell them apart. We give every page its own subject, title and description across the whole site, then measure the change in Search Console.", secondary: seo };
  }
  if (has("rendering", "warn")) {
    return { title: "Your content waits for JavaScript", body: "Many crawlers see an almost empty page. We put the content in the HTML.", secondary: software };
  }
  if (has("cwv", "fail") || (report.findings.find((f) => f.id === "lighthouse")?.severity === "warn" && has("cwv", "warn"))) {
    return { title: "Speed is costing you visitors", body: "Visitors wait too long and leave. We make it fast and measure the difference.", secondary: software };
  }
  if (issues.length > 0) {
    return { title: "Want these fixed properly?", body: "We fix it across the whole site and measure the result.", secondary: seo };
  }
  if (!verdict(report).firm) {
    return { title: "Want the gaps checked properly?", body: "We found nothing to fix in what we could check. We look at the rest in Search Console, where Google says what it sees.", secondary: seo };
  }
  return { title: "Ready for the next step?", body: "This page is in good shape. A full audit covers every page.", secondary: seo };
}

export function AuditReportView({ report, performance, onRetry }: { report: AuditReport; performance: PerformanceState; onRetry?: () => void }) {
  const [copied, setCopied] = useState(false);
  const finalUrl = new URL(report.finalUrl);
  const host = finalUrl.hostname.replace(/^www\./, "");
  const issues = report.findings.filter((f) => f.severity === "fail" || f.severity === "warn");
  const unverified = report.findings.filter((f) => f.severity === "unverified");
  // Everything else: passed checks and notes.
  const rest = useMemo(() => {
    const map = new Map<CategoryKey, Finding[]>();
    for (const f of report.findings) {
      if (f.severity !== "pass" && f.severity !== "info") continue;
      map.set(f.category, [...(map.get(f.category) ?? []), f]);
    }
    return map;
  }, [report.findings]);
  const count = (severity: Severity) => report.findings.filter((f) => f.severity === severity).length;
  const counts = { fail: issues.filter((f) => f.severity === "fail" && isCounted(f)).length, warn: issues.filter((f) => f.severity === "warn" && isCounted(f)).length, pass: count("pass") };
  const notScored = issues.filter((f) => !isCounted(f)).length;
  const step = nextStep(report, issues);
  const blocked = report.blocked;
  // The overall score waits for Google's speed test: speed is a quarter of it and can cap it, so a
  // number shown before then would be too generous.
  const pending = performance.status === "running";
  const score = pending ? null : report.score;
  // "Good" and "Excellent" only when the checks behind them were made: otherwise the number shows without a verdict.
  const result = verdict(report);
  const incomplete = !blocked && score !== null && !result.firm;
  // Google's test often gets into a page we couldn't: its checks then lead, and the block is a short note.
  const googleChecks = blocked && performance.status === "done" && !performance.performance.labBlocked ? (performance.performance.seoChecks ?? []) : [];
  const who = blocked?.provider ? `${blocked.provider}’s bot protection` : "The site’s bot protection";
  // A blocked page shows only the categories something could be checked in.
  const shown = report.categories.filter((c) => isScored(c.key) && (!blocked || c.score !== null || (c.key === "performance" && pending)));
  const shade = (value: number | null) => (incomplete ? "text-ink-muted" : tone(value));

  const problems = count("fail");
  // Held in memory for an enquiry sent from this tab (components/site/journey.ts); never stored or sent otherwise.
  useEffect(() => {
    if (pending) return;
    recordAudit({ page: `${finalUrl.hostname}${finalUrl.pathname === "/" ? "" : finalUrl.pathname}`.slice(0, 200), score: report.score, problems });
  }, [pending, report.score, problems, finalUrl.hostname, finalUrl.pathname]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reportSummary(report, window.location.href));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const link = "text-small text-ink-soft underline decoration-line-strong underline-offset-2 hover:text-cobalt-700";

  return (
    <article aria-labelledby="audit-result-title" className="mt-14">
      {/* Score */}
      <section className="grid grid-cols-1 gap-x-6 gap-y-10 border-t border-ink pt-10 lg:grid-cols-12">
        <div className="flex items-center gap-6 sm:gap-8 lg:col-span-5">
          <div className="relative">
            <ScoreRing score={score ?? 0} muted={incomplete} />
            <p className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={cn("font-display text-title font-medium tabular-nums", shade(score))}>{pending ? "…" : (score ?? "–")}</span>
              <span className="text-small text-ink-muted">{pending ? "scoring" : score === null ? "no score" : "out of 100"}</span>
            </p>
          </div>
          <div className="min-w-0">
            <p className={cn("font-label text-label uppercase", shade(score))}>
              {pending ? "Waiting for Google" : result.label}
            </p>
            {!pending && score !== null && report.capped ? (
              <p className="mt-2 max-w-measure text-small text-pretty text-ink-soft">
                <span className="font-medium text-ink">Capped at {report.capped.limit}.</span> {report.capped.reason}
                {report.capped.causes.length > 0 ? ` Found: ${listTitles(report.capped.causes)}.` : ""}
              </p>
            ) : null}
            {incomplete && result.note ? <p className="mt-2 max-w-measure text-small text-pretty text-ink-soft">{result.note}</p> : null}
            <h2 id="audit-result-title" className="mt-2 font-display text-heading font-medium break-words text-ink">
              {host}
            </h2>
            <p className="mt-3 text-small text-ink-soft">
              <span className="text-signal-error">{counts.fail} {counts.fail === 1 ? "problem" : "problems"}</span> · <span className="text-saffron-800">{counts.warn} to improve</span> · {counts.pass} passed
              {notScored > 0 ? ` · ${notScored} more not scored` : ""}
              {unverified.length > 0 ? ` · ${unverified.length} not checked` : ""}
            </p>
            <p className="mt-2 max-w-measure text-small text-pretty text-ink-muted">
              {blocked
                ? blocked.kind === "disallowed"
                  ? "The site’s robots.txt asks our checker not to read the page, so this covers what we could check around it."
                  : blocked.kind === "unavailable"
                  ? "The server was too busy to show us the page, so this covers what we could check around it."
                  : `${who} kept our checker out of the page itself, so this covers what we could check around it${score === null && !pending ? "" : ", including Google’s speed data"}.`
                : report.score === null
                  ? "This address isn’t an HTML page, so most checks don’t apply and a score would mean nothing."
                  : "Technical and on-page health of this page. Rankings also depend on your content, the sites linking to you and your competition, which no single-page audit can see."}
            </p>
          </div>
        </div>
        {shown.length === 0 ? null : (
          <ul className="list-none border-b border-line lg:col-span-6 lg:col-start-7" aria-label="Scores by category">
            {shown.map((c) => (
              <li key={c.key} className="grid grid-cols-[1fr_auto] items-center gap-x-4 border-t border-line py-2.5">
                <span className="text-small text-ink">{c.label}</span>
                <span className={cn("text-small font-medium tabular-nums", tone(c.score))}>{c.score ?? (c.key === "performance" && pending ? "…" : "–")}</span>
                <span aria-hidden className="col-span-2 mt-1.5 block h-px bg-line">
                  {c.score !== null ? <span className="block h-px transition-[width] duration-700 ease-out-quart" style={{ width: `${c.score}%`, background: stroke(c.score) }} /> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LighthouseStrip state={performance} onRetry={onRetry} />

      {/* What to fix */}
      <section aria-labelledby="audit-priorities" className="mt-section">
        {blocked && googleChecks.length > 0 ? (
          <>
            <SectionTitle id="audit-priorities">What Google found on the page</SectionTitle>
            <p className="mt-3 max-w-measure text-body text-pretty text-ink-soft">
              {blocked.kind === "disallowed" ? "The site’s robots.txt asks our checker not to read the page" : blocked.kind === "unavailable" ? "The server was too busy for our checker" : `${who} turned our checker away`}, but Google’s own test opened the page. It says whether each of these is there, not how good it is.
            </p>
            <GoogleChecks checks={googleChecks} />
          </>
        ) : blocked ? (
          <>
            <SectionTitle id="audit-priorities">{blocked.kind === "disallowed" ? "robots.txt keeps our checker out" : blocked.kind === "unavailable" ? "The server asked us to come back later" : "Bot protection kept our checker out"}</SectionTitle>
            <p className="mt-3 max-w-measure text-body text-pretty text-ink-soft">
              {blocked.kind === "disallowed"
                ? "Our checker obeys robots.txt, so it didn’t open the page: titles, headings, links and structured data weren’t checked. “What we couldn’t check” says how to let it in."
                : blocked.kind === "unavailable"
                ? "It said it was temporarily unavailable, so we couldn’t read the page’s content. Try again in a minute; if it keeps happening, search engines meet it too."
                : `${who} answered our checker with a challenge instead of the page, so we couldn’t read its content: titles, headings, links and structured data. Google is usually let through (check with “Test live URL” in Search Console), but AI assistants’ crawlers, link previews and SEO tools often aren’t. Everything we could check around the page is here.`}
            </p>
          </>
        ) : issues.length > 0 ? (
          <>
            <SectionTitle id="audit-priorities">What to fix</SectionTitle>
            <ul className="mt-6 list-none border-b border-line">
              {issues.map((f) => (
                <FindingRow key={f.id} finding={f} />
              ))}
            </ul>
          </>
        ) : (
          <SectionTitle id="audit-priorities">{unverified.length > 0 ? "Nothing to fix in what we checked" : "Nothing to fix"}</SectionTitle>
        )}
      </section>

      {blocked && issues.length > 0 ? (
        <section aria-labelledby="audit-fixes" className="mt-section">
          <SectionTitle id="audit-fixes">What to fix</SectionTitle>
          <ul className="mt-6 list-none border-b border-line">
            {issues.map((f) => (
              <FindingRow key={f.id} finding={f} />
            ))}
          </ul>
        </section>
      ) : null}

      {/* Kept apart from the problems: not finding out is not a fault */}
      {unverified.length > 0 ? (
        <section aria-labelledby="audit-unverified" className="mt-section">
          <SectionTitle id="audit-unverified">What we couldn’t check</SectionTitle>
          <p className="mt-3 max-w-measure text-body text-pretty text-ink-soft">These are not problems we found. They count neither for nor against the score.</p>
          <ul className="mt-6 list-none border-b border-line">
            {unverified.map((f) => (
              <FindingRow key={f.id} finding={f} />
            ))}
          </ul>
        </section>
      ) : null}

      {/* Next step */}
      <section aria-labelledby="audit-next" className="mt-section border-t border-line bg-haze px-6 py-10 sm:px-10 print:hidden">
        <h2 id="audit-next" className="max-w-[26ch] font-display text-heading font-medium text-balance text-ink">
          {step.title}
        </h2>
        <p className="mt-3 max-w-measure text-body text-pretty text-ink-soft">{step.body}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/#contact" size="lg" arrow="right" prefetch={false} onClick={() => track("seo_audit_contact_click", { score: score ?? -1 })}>
            Talk to us about it
          </ButtonLink>
          <ButtonLink href={step.secondary.href} size="lg" variant="secondary" prefetch={false}>
            {step.secondary.label}
          </ButtonLink>
        </div>
      </section>

      {/* Detail, one tap away */}
      <div className="mt-section border-b border-line">
        {performance.status === "done" ? (
          <Fold title="Speed details">
            <SpeedDetails performance={performance.performance} />
          </Fold>
        ) : null}
        {blocked ? null : (
          <Fold title="How the page reads">
            <div className="grid grid-cols-1 gap-x-6 gap-y-8 lg:grid-cols-2">
              <SearchPreview report={report} />
              <Facts report={report} />
            </div>
          </Fold>
        )}
        <Fold title="Search engines and AI assistants" meta="Not scored">
          <CrawlerTable crawlers={report.crawlers} />
        </Fold>
        <Fold title="Every other check" meta={`${counts.pass} passed`}>
          {CATEGORIES.map(({ key }) => {
            const list = rest.get(key);
            const category = report.categories.find((c) => c.key === key);
            if (!list?.length || !category) return null;
            return (
              <section key={key} aria-labelledby={`audit-${key}-title`} className="mt-6 first:mt-0">
                <h3 id={`audit-${key}-title`} className="text-small font-medium text-ink">
                  {category.label}
                </h3>
                <ul className="mt-2 list-none border-b border-line">
                  {list.map((f) => (
                    <FindingRow key={f.id} finding={f} />
                  ))}
                </ul>
              </section>
            );
          })}
        </Fold>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 print:hidden">
        <button type="button" onClick={copy} className={link}>
          {copied ? "Copied" : "Copy summary"}
        </button>
        <button type="button" onClick={() => window.print()} className={link}>
          Save as PDF
        </button>
        <a href={METHODOLOGY} className={link}>
          How scoring works
        </a>
      </div>
    </article>
  );
}
