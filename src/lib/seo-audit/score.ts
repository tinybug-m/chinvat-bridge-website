import type { AuditReport, CategoryKey, CategoryScore, Finding, ScoreCap } from "./types";

/*
 * Scores: within a category each scored finding earns its weight in full (pass), half (warn) or not
 * at all (fail). Findings with weight 0, info and unverified findings don't count: notes, preferences
 * and checks we couldn't complete never move the score. The overall score weights the categories by
 * how much they matter for search; social sharing and AI assistants' access are reported but carry no
 * weight (sharing isn't search, and there is no defensible "AI visibility" number). A critical failure
 * (confirmed: Google can't read or index the page) caps the overall score at 40, however tidy the rest is.
 * What only may keep a page out (a doubt) never caps; it stops the label instead (verdict).
 *
 * Meeting the bare minimum earns nothing: answering 200, allowing indexing, letting Googlebot in and
 * using HTTPS are entry requirements every live site meets, so their passes carry no credit (failing
 * them still costs, and caps the score). Otherwise every working site started with a head start that
 * hid its real problems.
 *
 * Caps (scoreCap) keep the label honest when averages would flatter. "Good" (90+) needs no confirmed
 * problem and fewer than 6 things to improve; "Excellent" (95+) fewer than 3. A page that isn't set
 * up for phones (Google indexes the mobile version), a slow one, or one with several problems or a
 * long list of things to improve is held further down, however fast or tidy the rest is. The
 * report names the cap and the findings behind it. The lowest cap wins. Caps count separate faults: one
 * fault seen by several checks counts once (SAME_FAULT). A page we couldn't read (bot protection) gets only a partial score, and only
 * when Google's speed data is in (partialScore); it can't rate "Good". The methodology page explains
 * each weight and cap.
 * Pure, so tests run it directly.
 */

export const CATEGORIES: { key: CategoryKey; label: string; weight: number }[] = [
  { key: "indexing", label: "Crawling and indexing", weight: 24 },
  { key: "content", label: "On-page content", weight: 17 },
  { key: "technical", label: "Technical", weight: 16 },
  { key: "performance", label: "Performance", weight: 25 },
  { key: "links", label: "Links", weight: 8 },
  { key: "images", label: "Images", weight: 6 },
  { key: "structured", label: "Structured data", weight: 4 },
  { key: "social", label: "Social sharing", weight: 0 },
  { key: "access", label: "Search engines and AI assistants", weight: 0 },
];

/** Categories that count towards the overall score. */
export const isScored = (key: CategoryKey) => (CATEGORIES.find((c) => c.key === key)?.weight ?? 0) > 0;

const CREDIT = { pass: 1, warn: 0.5, fail: 0 } as const;
export const CRITICAL_CAP = 40;
export const SLOW_CAP = 70;
export const MOBILE_CAP = 60;
export const MANY_PROBLEMS_CAP = 59;
export const PROBLEMS_FOR_MANY = 5;
/** Well inside "Needs work": several confirmed problems, a long list of things to improve, or almost no text. */
export const SEVERAL_ISSUES_CAP = 74;
export const PROBLEMS_FOR_SEVERAL = 3;
export const RECOMMENDATIONS_FOR_SEVERAL = 10;
/** Labels (scoreLabel): 95+ Excellent, 90–94 Good, 50–89 Needs work, under 50 Poor. */
export const EXCELLENT_MIN = 95;
export const GOOD_MIN = 90;
/** Highest score below "Good": any confirmed problem, or this many things to improve, holds a page here. */
export const NOT_GOOD_CAP = GOOD_MIN - 1;
export const RECOMMENDATIONS_FOR_NOT_GOOD = 6;
/** Highest score below "Excellent": this many things to improve holds a page here. */
export const NOT_EXCELLENT_CAP = EXCELLENT_MIN - 1;
export const RECOMMENDATIONS_FOR_NOT_EXCELLENT = 3;
/** Entry requirements: failing them costs, passing them earns nothing. */
const BASELINE_IDS = new Set(["status", "noindex", "robots", "content-type", "https"]);
/** Findings whose failure means the site is slow for visitors (see SLOW_CAP). */
const SLOW_IDS = new Set(["cwv", "lighthouse"]);

export function categoryScores(findings: Finding[]): CategoryScore[] {
  return CATEGORIES.map(({ key, label }) => {
    const scored = findings.filter(
      (f) => f.category === key && (f.severity === "pass" || f.severity === "warn" || f.severity === "fail") && f.weight > 0 && !(f.severity === "pass" && BASELINE_IDS.has(f.id)),
    );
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

/** The categories' weighted average, before any cap. */
export function averageScore(categories: CategoryScore[]): number {
  let total = 0;
  let weights = 0;
  for (const category of categories) {
    if (category.score === null) continue;
    const weight = CATEGORIES.find((c) => c.key === category.key)?.weight ?? 0;
    if (weight === 0) continue;
    total += category.score * weight;
    weights += weight;
  }
  return weights > 0 ? Math.round(total / weights) : 0;
}

export function overallScore(categories: CategoryScore[], findings: Finding[]): number {
  const score = averageScore(categories);
  const cap = scoreCap(findings);
  return cap ? Math.min(score, cap.limit) : score;
}

/**
 * Findings that describe one fault from different sides, by the name they are counted under: a slow page
 * shows up in the lab and in real visits, a wrong canonical in up to three checks, and a page without
 * text in two. Each check keeps its own weight in the average (each is its own measurement), but the
 * caps count faults, so one fault counts once.
 */
const SAME_FAULT: Record<string, string> = {
  lighthouse: "speed",
  cwv: "speed",
  canonical: "canonical",
  "canonical-https": "canonical",
  "canonical-target": "canonical",
  words: "text",
  rendering: "text",
};

/** The separate faults behind the scored problems and recommendations; one that has both is a problem. */
function faults(findings: Finding[]): { problems: Finding[][]; recommendations: Finding[][] } {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) {
    if (f.weight <= 0 || !isScored(f.category) || (f.severity !== "fail" && f.severity !== "warn")) continue;
    const key = SAME_FAULT[f.id] ?? f.id;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const all = [...groups.values()];
  const isProblem = (group: Finding[]) => group.some((f) => f.severity === "fail");
  return { problems: all.filter(isProblem).map((g) => g.filter((f) => f.severity === "fail")), recommendations: all.filter((g) => !isProblem(g)) };
}

/**
 * The lowest cap that applies to these findings, with the reason and the findings behind it, both shown
 * in the report; null when none does. Caps that tie are given together: fixing one would leave the other.
 */
export function scoreCap(findings: Finding[]): ScoreCap | null {
  const { problems, recommendations } = faults(findings);
  const caps: { limit: number; reason: string; causes: Finding[] }[] = [];
  const cap = (limit: number, reason: string, causes: Finding[]) => caps.push({ limit, reason, causes });
  const failing = (test: (f: Finding) => boolean) => findings.filter((f) => f.severity === "fail" && test(f));

  const critical = failing((f) => Boolean(f.critical));
  if (critical.length > 0) cap(CRITICAL_CAP, "Google can't read or index the page as it stands, so nothing else counts for much until that is fixed.", critical);
  if (problems.length >= PROBLEMS_FOR_MANY) cap(MANY_PROBLEMS_CAP, `${problems.length} separate confirmed problems: the score can't go above ${MANY_PROBLEMS_CAP} until some are fixed.`, problems.flat());
  const viewport = failing((f) => f.id === "viewport");
  if (viewport.length > 0) cap(MOBILE_CAP, `The page isn't set up for phones. Google indexes the mobile version of pages, so the score can't go above ${MOBILE_CAP} until it is.`, viewport);
  const slow = failing((f) => SLOW_IDS.has(f.id));
  if (slow.length > 0) cap(SLOW_CAP, `The page is slow for visitors on phones, so the score can't go above ${SLOW_CAP}.`, slow);
  if (problems.length >= PROBLEMS_FOR_SEVERAL && problems.length < PROBLEMS_FOR_MANY)
    cap(SEVERAL_ISSUES_CAP, `${problems.length} separate confirmed problems: the score can't go above ${SEVERAL_ISSUES_CAP} with that many.`, problems.flat());
  const noText = findings.filter((f) => f.id === "words" && f.severity === "warn" && f.weight > 0);
  if (noText.length > 0)
    cap(SEVERAL_ISSUES_CAP, `The page has almost no text, so search engines have little to understand it by: the score can't go above ${SEVERAL_ISSUES_CAP} until it says what you offer.`, noText);
  if (recommendations.length >= RECOMMENDATIONS_FOR_SEVERAL)
    cap(SEVERAL_ISSUES_CAP, `${recommendations.length} separate things to improve: the score can't go above ${SEVERAL_ISSUES_CAP} with that many basics missing.`, recommendations.flat());
  // "Good" means nothing confirmed wrong and only a few things to improve; "Excellent", almost nothing. An average alone forgives too much.
  if (problems.length >= 1)
    cap(NOT_GOOD_CAP, problems.length === 1 ? "A confirmed problem: a page can't rate “Good” until it is fixed." : `${problems.length} separate confirmed problems: a page can't rate “Good” until they are fixed.`, problems.flat());
  if (recommendations.length >= RECOMMENDATIONS_FOR_NOT_GOOD) cap(NOT_GOOD_CAP, `${recommendations.length} separate things to improve: a page can't rate “Good” with that many.`, recommendations.flat());
  if (recommendations.length >= RECOMMENDATIONS_FOR_NOT_EXCELLENT && recommendations.length < RECOMMENDATIONS_FOR_NOT_GOOD)
    cap(NOT_EXCELLENT_CAP, `${recommendations.length} separate things to improve: a page can't rate “Excellent” with that many.`, recommendations.flat());

  if (caps.length === 0) return null;
  const limit = Math.min(...caps.map((c) => c.limit));
  const lowest = caps.filter((c) => c.limit === limit);
  return { limit, reason: lowest.map((c) => c.reason).join(" "), causes: [...new Set(lowest.flatMap((c) => c.causes.map((f) => f.title)))] };
}

/** Highest partial score: checks made around a page we couldn't read never add up to "Good". */
export const PARTIAL_CAP = NOT_GOOD_CAP;

/**
 * The score of a page bot protection kept us from reading, from the checks we could still make: the
 * site-wide ones and Google's speed data. Null without speed data (a handful of site-wide checks is
 * too little to score), and never above PARTIAL_CAP.
 */
export function partialScore(categories: CategoryScore[], findings: Finding[]): { score: number; capped?: ScoreCap } | null {
  if (categories.find((c) => c.key === "performance")?.score == null) return null;
  const average = averageScore(categories);
  const partial: ScoreCap = { limit: PARTIAL_CAP, reason: "We couldn't read the page itself, so this covers speed and the site-wide checks only, and can't rate “Good”.", causes: [] };
  const found = scoreCap(findings);
  const cap = found && found.limit <= partial.limit ? found : partial;
  return average > cap.limit ? { score: cap.limit, capped: cap } : { score: average };
}

/**
 * What to call the report's result. The label goes with the number only when the checks behind it were
 * made: a partial audit, one without speed, and a page that may be out of Google's results for a reason
 * we couldn't confirm are never called "Good" or "Excellent". `firm` is false when the label is withheld,
 * and `note` says why. A confirmed critical failure needs nothing else: it is "Poor" whatever is missing.
 */
export function verdict(report: Pick<AuditReport, "score" | "blocked" | "categories" | "findings">): { label: string; firm: boolean; note?: string } {
  const { score, blocked, categories, findings } = report;
  if (blocked) return { label: score === null ? "Partial check" : "Partial score", firm: false, note: "We couldn't read the page itself, so most checks were not made." };
  if (score === null) return { label: "No score", firm: false };
  if (findings.some((f) => f.critical && f.severity === "fail")) return { label: scoreLabel(score), firm: true };
  if (categories.find((c) => c.key === "performance")?.score == null) return { label: "Incomplete · speed not measured", firm: false, note: "Speed is a quarter of the score and can cap it, so this number may be too generous." };
  const doubts = findings.filter((f) => f.doubt && f.severity !== "pass");
  if (score >= GOOD_MIN && doubts.length > 0)
    return { label: "Indexing not confirmed", firm: false, note: `The checks we made came out well, but this may keep the page out of Google's results: ${listTitles(doubts.map((f) => f.title))}.` };
  return { label: scoreLabel(score), firm: true };
}

/** Finding titles as one phrase: the first few, then how many more. */
export function listTitles(titles: string[], most = 3): string {
  const shown = titles.slice(0, most).map((t) => `“${t}”`);
  const more = titles.length - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : (shown[0] ?? "");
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
  if (score >= EXCELLENT_MIN) return "Excellent";
  if (score >= GOOD_MIN) return "Good";
  if (score >= 50) return "Needs work";
  return "Poor";
}
