import "server-only";
import { lighthouseMetChallenge } from "./challenge";
import { renderedIndexing } from "./directives";
import { googleChecks } from "./google-checks";
import type { Metric, PerformanceReport } from "./types";

/*
 * Google PageSpeed Insights (Lighthouse lab data plus Chrome UX Report field data), mobile strategy.
 * PAGESPEED_API_KEY raises the quota from Google's shared keyless allowance, which is often
 * exhausted; without a key the audit still runs and says performance was not measured.
 * https://developers.google.com/speed/docs/insights/v5/get-started
 */

const ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
// Slow, heavy sites routinely take Lighthouse 45–90 seconds; the route allows 120 (Fluid compute).
const TIMEOUT_MS = 100_000;

type Rating = Metric["rating"];
const RATING: Record<string, Rating> = { FAST: "good", AVERAGE: "average", SLOW: "poor" };

const FIELD_METRICS: { key: string; label: string; format: (p: number) => string }[] = [
  { key: "LARGEST_CONTENTFUL_PAINT_MS", label: "Largest Contentful Paint", format: (p) => `${(p / 1000).toFixed(1)} s` },
  { key: "INTERACTION_TO_NEXT_PAINT", label: "Interaction to Next Paint", format: (p) => `${Math.round(p)} ms` },
  { key: "CUMULATIVE_LAYOUT_SHIFT_SCORE", label: "Cumulative Layout Shift", format: (p) => (p / 100).toFixed(2) },
  { key: "FIRST_CONTENTFUL_PAINT_MS", label: "First Contentful Paint", format: (p) => `${(p / 1000).toFixed(1)} s` },
  { key: "EXPERIMENTAL_TIME_TO_FIRST_BYTE", label: "Time to First Byte", format: (p) => `${(p / 1000).toFixed(1)} s` },
];

const LAB_METRICS: { key: string; label: string }[] = [
  { key: "largest-contentful-paint", label: "Largest Contentful Paint" },
  { key: "cumulative-layout-shift", label: "Cumulative Layout Shift" },
  { key: "total-blocking-time", label: "Total Blocking Time" },
  { key: "first-contentful-paint", label: "First Contentful Paint" },
  { key: "speed-index", label: "Speed Index" },
];

interface LighthouseAudit {
  title?: string;
  score?: number | null;
  displayValue?: string;
  scoreDisplayMode?: string;
  details?: { type?: string; overallSavingsMs?: number; items?: { url?: string; source?: string | { type?: string; snippet?: string; url?: string } }[] };
  warnings?: string[];
  /** Lighthouse 11+: estimated savings per metric, in ms (CLS unitless). */
  metricSavings?: Record<string, number>;
}

/** Estimated time saved by fixing an audit: its own figure, else its LCP or FCP saving. */
const savingsMs = (a: LighthouseAudit) => a.details?.overallSavingsMs ?? a.metricSavings?.LCP ?? a.metricSavings?.FCP ?? 0;

interface PsiResponse {
  loadingExperience?: { id?: string; overall_category?: string; metrics?: Record<string, { percentile?: number; category?: string }>; origin_fallback?: boolean };
  originLoadingExperience?: PsiResponse["loadingExperience"];
  lighthouseResult?: {
    mainDocumentUrl?: string;
    finalDisplayedUrl?: string;
    finalUrl?: string;
    runtimeError?: { code?: string };
    categories?: Record<string, { score?: number | null; auditRefs?: { id: string; weight?: number }[] }>;
    audits?: Record<string, LighthouseAudit>;
  };
}

const labRating = (score: number | null | undefined): Rating => (score == null ? null : score >= 0.9 ? "good" : score >= 0.5 ? "average" : "poor");
const pct = (score: number | null | undefined) => (typeof score === "number" ? Math.round(score * 100) : null);

export class PageSpeedUnavailable extends Error {}

/** `signal` stops the request early (the visitor left), on top of the timeout. */
export async function runPageSpeed(url: string, signal?: AbortSignal): Promise<PerformanceReport> {
  const params = new URLSearchParams({ url, strategy: "mobile" });
  for (const category of ["performance", "accessibility", "best-practices", "seo"]) params.append("category", category);
  const key = process.env.PAGESPEED_API_KEY?.trim();
  if (key) params.set("key", key);

  let response: Response;
  try {
    response = await fetch(`${ENDPOINT}?${params}`, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new PageSpeedUnavailable("Google PageSpeed Insights took too long to answer.");
  }
  if (response.status === 429) throw new PageSpeedUnavailable("Google’s PageSpeed quota is used up for now.");
  if (!response.ok) throw new PageSpeedUnavailable("Google PageSpeed Insights could not test this page.");
  const data = (await response.json()) as PsiResponse;
  const lighthouse = data.lighthouseResult;
  const audits = lighthouse?.audits ?? {};

  const experience = data.loadingExperience?.metrics && !data.loadingExperience.origin_fallback ? data.loadingExperience : data.originLoadingExperience;
  const field =
    experience?.metrics && Object.keys(experience.metrics).length > 0
      ? {
          scope: (experience === data.loadingExperience ? "url" : "origin") as "url" | "origin",
          overall: RATING[experience.overall_category ?? ""] ?? null,
          metrics: FIELD_METRICS.flatMap(({ key: metricKey, label, format }) => {
            const m = experience.metrics?.[metricKey];
            return typeof m?.percentile === "number" ? [{ key: metricKey, label, display: format(m.percentile), rating: RATING[m.category ?? ""] ?? null }] : [];
          }),
        }
      : null;

  if (lighthouseMetChallenge(audits)) {
    // The lab run timed the challenge. Real visitors' data (Chrome UX Report) is still the site's own.
    if (!field) throw new PageSpeedUnavailable("Google’s test met the same bot protection, so it couldn’t measure the page.");
    return { strategy: "mobile", labBlocked: true, seoIssues: [], scores: { performance: null, accessibility: null, bestPractices: null, seo: null }, lab: [], field, opportunities: [] };
  }

  const opportunities = Object.values(audits)
    // Opportunities (Lighthouse ≤12) and insights (13+) alike: failing audits with a time saving.
    .filter((a) => typeof a.score === "number" && a.score < 0.9 && a.scoreDisplayMode !== "informative" && a.scoreDisplayMode !== "notApplicable" && savingsMs(a) >= 50)
    .sort((a, b) => savingsMs(b) - savingsMs(a))
    .slice(0, 6)
    .map((a) => ({ title: a.title ?? "", savings: `≈ ${(savingsMs(a) / 1000).toFixed(1)} s` }));

  const seoIssues = (lighthouse?.categories?.seo?.auditRefs ?? [])
    .filter((ref) => (ref.weight ?? 0) > 0 && audits[ref.id]?.score === 0)
    .map((ref) => ({ id: ref.id, title: audits[ref.id]?.title ?? ref.id }));
  const indexing = renderedIndexing(lighthouse);

  return {
    strategy: "mobile",
    seoIssues,
    seoChecks: googleChecks(lighthouse),
    ...(indexing !== undefined ? { indexing } : {}),
    scores: {
      performance: pct(lighthouse?.categories?.performance?.score),
      accessibility: pct(lighthouse?.categories?.accessibility?.score),
      bestPractices: pct(lighthouse?.categories?.["best-practices"]?.score),
      seo: pct(lighthouse?.categories?.seo?.score),
    },
    lab: LAB_METRICS.flatMap(({ key: auditKey, label }) => {
      const a = audits[auditKey];
      return a?.displayValue ? [{ key: auditKey, label, display: a.displayValue.replace(/ /g, " "), rating: labRating(a.score) }] : [];
    }),
    field,
    opportunities,
  };
}
