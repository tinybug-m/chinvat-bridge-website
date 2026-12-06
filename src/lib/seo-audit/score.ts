import type { CategoryKey, CategoryScore, Finding } from "./types";

/*
 * Scores: within a category each scored finding earns its weight in full (pass), half (warn) or not
 * at all (fail); info findings don't count. The overall score weights the categories by how much
 * they matter for search. A critical failure (the page can't be indexed at all) caps the overall
 * score at 40, however tidy the rest is. Pure, so tests run it directly.
 */

export const CATEGORIES: { key: CategoryKey; label: string; weight: number }[] = [
  { key: "indexing", label: "Crawling and indexing", weight: 25 },
  { key: "content", label: "On-page content", weight: 20 },
  { key: "technical", label: "Technical", weight: 18 },
  { key: "performance", label: "Performance", weight: 15 },
  { key: "links", label: "Links", weight: 8 },
  { key: "images", label: "Images", weight: 6 },
  { key: "structured", label: "Structured data", weight: 5 },
  { key: "social", label: "Social sharing", weight: 3 },
];

const CREDIT = { pass: 1, warn: 0.5, fail: 0 } as const;
export const CRITICAL_CAP = 40;

export function categoryScores(findings: Finding[]): CategoryScore[] {
  return CATEGORIES.map(({ key, label }) => {
    const scored = findings.filter((f) => f.category === key && f.severity !== "info" && f.weight > 0);
    const counts = { pass: 0, warn: 0, fail: 0 };
    let earned = 0;
    let possible = 0;
    for (const f of scored) {
      const severity = f.severity as keyof typeof CREDIT;
      counts[severity] += 1;
      earned += CREDIT[severity] * f.weight;
      possible += f.weight;
    }
    return { key, label, score: possible > 0 ? Math.round((earned / possible) * 100) : null, counts };
  });
}

export function overallScore(categories: CategoryScore[], findings: Finding[]): number {
  let total = 0;
  let weights = 0;
  for (const category of categories) {
    if (category.score === null) continue;
    const weight = CATEGORIES.find((c) => c.key === category.key)?.weight ?? 0;
    total += category.score * weight;
    weights += weight;
  }
  const score = weights > 0 ? Math.round(total / weights) : 0;
  return findings.some((f) => f.critical && f.severity === "fail") ? Math.min(score, CRITICAL_CAP) : score;
}

const SEVERITY_ORDER = { fail: 0, warn: 1, info: 2, pass: 3 } as const;

/** What to fix first: failures before warnings, then by the check's weight times its category's. */
export function prioritise(findings: Finding[]): Finding[] {
  const categoryWeight = (key: CategoryKey) => CATEGORIES.find((c) => c.key === key)?.weight ?? 0;
  return [...findings].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      Number(Boolean(b.critical)) - Number(Boolean(a.critical)) ||
      b.weight * categoryWeight(b.category) - a.weight * categoryWeight(a.category),
  );
}

export function scoreLabel(score: number): string {
  if (score >= 90) return "Excellent";
  if (score >= 75) return "Good";
  if (score >= 50) return "Needs work";
  return "Poor";
}
