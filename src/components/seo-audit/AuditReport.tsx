"use client";

import { useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/system/Button";
import { cn } from "@/lib/utils";
import { CATEGORIES, scoreLabel } from "@/lib/seo-audit/score";
import type { AuditReport, CategoryKey, Finding, Metric, PerformanceReport, Severity } from "@/lib/seo-audit/types";
import { reportSummary } from "./summary";

/*
 * The audit report, in the site's grammar: hairlines instead of boxes, one display number, cobalt
 * for what is good, saffron for what needs work and the error red for what is broken. Severity is
 * always spelled out in words as well as colour.
 */

export type PerformanceState = { status: "idle" } | { status: "running" } | { status: "done"; performance: PerformanceReport } | { status: "unavailable"; reason: string };

const SEVERITY: Record<Severity, { label: string; text: string; mark: string }> = {
  fail: { label: "Fix", text: "text-signal-error", mark: "bg-signal-error" },
  warn: { label: "Improve", text: "text-saffron-800", mark: "bg-saffron-500" },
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
        Google is loading the page on a simulated phone. This usually takes 15–30 seconds; the rest of the report is ready below.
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
        <h3 className="text-small font-medium text-ink">Lighthouse, mobile</h3>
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

export function AuditReportView({ report, performance }: { report: AuditReport; performance: PerformanceState }) {
  const [showPassed, setShowPassed] = useState(false);
  const [copied, setCopied] = useState(false);
  const host = new URL(report.finalUrl).hostname;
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
  const counts = { fail: 0, warn: 0, pass: 0 };
  for (const f of report.findings) if (f.severity !== "info") counts[f.severity] += 1;
  const audited = new Date(report.auditedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  const categoryOrder = CATEGORIES.map((c) => c.key);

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
            <ScoreRing score={report.score} />
            <p className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={cn("font-display text-title font-medium tabular-nums", tone(report.score))}>{report.score}</span>
              <span className="text-small text-ink-muted">out of 100</span>
            </p>
          </div>
          <div className="min-w-0">
            <p className={cn("font-label text-label uppercase", tone(report.score))}>{scoreLabel(report.score)}</p>
            <h2 id="audit-result-title" className="mt-2 font-display text-heading font-medium break-words text-ink">
              {host}
            </h2>
            <p className="mt-2 text-small text-ink-muted">Audited {audited}</p>
            <p className="mt-3 text-small text-ink-soft">
              <span className="text-signal-error">{counts.fail} to fix</span>, <span className="text-saffron-800">{counts.warn} to improve</span>, {counts.pass} passed
            </p>
          </div>
        </div>
        <ul className="list-none border-b border-line lg:col-span-6 lg:col-start-7" aria-label="Scores by category">
          {report.categories.map((c) => (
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
      </section>

      <div className="mt-8 flex flex-wrap gap-3 print:hidden">
        <Button variant="secondary" onClick={copy}>
          {copied ? "Copied" : "Copy summary"}
        </Button>
        <Button variant="secondary" onClick={() => window.print()}>
          Save as PDF
        </Button>
      </div>

      {/* Priorities */}
      {topFixes.length > 0 ? (
        <section aria-labelledby="audit-priorities" className="mt-section">
          <SectionTitle id="audit-priorities">Fix these first</SectionTitle>
          <p className="mt-3 max-w-measure text-body text-pretty text-ink-soft">The issues that cost the most, most important first.</p>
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
          return (
            <section key={key} id={`audit-${key}`} aria-labelledby={`audit-${key}-title`} className="mt-10 scroll-mt-24">
              <div className="flex items-baseline justify-between gap-4">
                <h3 id={`audit-${key}-title`} className="font-display text-subheading font-medium text-ink">
                  {category.label}
                </h3>
                <span className={cn("text-small font-medium tabular-nums", tone(category.score))}>{category.score ?? "–"}</span>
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
        <h2 id="audit-next" className="max-w-[22ch] font-display text-heading font-medium text-balance text-ink">
          {issues.length > 0 ? "Want these fixed properly?" : "Ready for the next step?"}
        </h2>
        <p className="mt-4 max-w-measure text-body text-pretty text-ink-soft">
          This audit reads one page. Our technical SEO work covers the whole site: crawling every page, fixing what holds it back, and measuring what changes in Search Console.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/#contact" size="lg" arrow="right" prefetch={false}>
            Talk to us about it
          </ButtonLink>
          <ButtonLink href="/services/seo" size="lg" variant="secondary" prefetch={false}>
            See our SEO service
          </ButtonLink>
        </div>
      </section>
    </article>
  );
}
