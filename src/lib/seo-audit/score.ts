import type { CategoryKey, CategoryScore, Finding } from "./types";

/*
 * Scores: within a category each scored finding earns its weight in full (pass), half (warn) or not
 * at all (fail). Findings with weight 0, info and unverified findings don't count: notes, preferences
 * and checks we couldn't complete never move the score. The overall score weights the categories by
 * how much they matter for search; social sharing and AI assistants' access are reported but carry no
 * weight (sharing isn't search, and there is no defensible "AI visibility" number). A critical failure
 * (the page can't be indexed at all) caps the overall score at 40, however tidy the rest is. A page
 * we couldn't read (bot protection) gets no score. The methodology page explains each weight.
 * Pure, so tests run it directly.
 */

export const CATEGORIES: { key: CategoryKey; label: string; weight: number }[] = [
  { key: "indexing", label: "Crawling and indexing", weight: 27 },
  { key: "content", label: "On-page content", weight: 20 },
  { key: "technical", label: "Technical", weight: 18 },
  { key: "performance", label: "Performance", weight: 15 },
  { key: "links", label: "Links", weight: 9 },
  { key: "images", label: "Images", weight: 6 },
  { key: "structured", label: "Structured data", weight: 5 },
  { key: "social", label: "Social sharing", weight: 0 },
  { key: "access", label: "Search engines and AI assistants", weight: 0 },
];

/** Categories that count towards the overall score. */
export const isScored = (key: CategoryKey) => (CATEGORIES.find((c) => c.key === key)?.weight ?? 0) > 0;

const CREDIT = { pass: 1, warn: 0.5, fail: 0 } as const;
export const CRITICAL_CAP = 40;

export function categoryScores(findings: Finding[]): CategoryScore[] {
  return CATEGORIES.map(({ key, label }) => {
    const scored = findings.filter((f) => f.category === key && (f.severity === "pass" || f.severity === "warn" || f.severity === "fail") && f.weight > 0);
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
    if (weight === 0) continue;
    total += category.score * weight;
    weights += weight;
  }
  const score = weights > 0 ? Math.round(total / weights) : 0;
  return findings.some((f) => f.critical && f.severity === "fail") ? Math.min(score, CRITICAL_CAP) : score;
}

const SEVERITY_ORDER = { fail: 0, warn: 1, unverified: 2, info: 3, pass: 4 } as const;

/**
 * What to fix first: confirmed problems before recommendations, critical ones first, then by how much
 * the check counts (its weight times its category's). Unscored recommendations come after scored ones.
 */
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
