import { performanceFindings, PSI_FINDING_IDS } from "./checks";
import { averageScore, categoryScores, overallScore, partialScore, prioritise, scoreCap } from "./score";
import type { AuditReport, Finding, PerformanceReport } from "./types";

/*
 * Turns findings into the scored part of a report. The first score and the one made when Google's speed
 * data arrives both come from scoreReport, so they can't follow different rules, and the cap a report
 * explains is always the one that set its score. Pure, so tests run it directly.
 */

type Scored = Pick<AuditReport, "findings" | "categories" | "score" | "capped">;

const RANK = { fail: 0, warn: 1, unverified: 2, info: 3, pass: 4 } as const;

/** One finding per id, the most serious: a check reported twice must not count twice. */
function unique(findings: Finding[]): Finding[] {
  const byId = new Map<string, Finding>();
  for (const f of findings) {
    const held = byId.get(f.id);
    if (!held || RANK[f.severity] < RANK[held.severity]) byId.set(f.id, f);
  }
  return [...byId.values()];
}

export function scoreReport(input: Finding[], blocked?: AuditReport["blocked"]): Scored {
  const findings = prioritise(unique(input));
  const categories = categoryScores(findings);
  if (blocked) {
    const partial = partialScore(categories, findings);
    return { findings, categories, score: partial?.score ?? null, ...(partial?.capped ? { capped: partial.capped } : {}) };
  }
  // Not a web page (a PDF, say): the few checks that ran don't describe it.
  if (findings.some((f) => f.id === "content-type" && f.severity === "unverified")) return { findings, categories, score: null };
  const score = overallScore(categories, findings);
  const cap = scoreCap(findings);
  // Explained only when it made a difference: a score already below the cap got there by itself.
  return { findings, categories, score, ...(cap && averageScore(categories) > cap.limit ? { capped: cap } : {}) };
}

/** The report with PageSpeed Insights folded in: its findings added (replacing earlier ones) and everything rescored. */
export function withPerformance(report: AuditReport, performance: PerformanceReport): AuditReport {
  const base = report.findings.filter((f) => f.category !== "performance" && !PSI_FINDING_IDS.has(f.id));
  const rest: AuditReport = { ...report };
  delete rest.capped;
  return { ...rest, ...scoreReport([...base, ...performanceFindings(performance, base, report.finalUrl)], report.blocked) };
}
