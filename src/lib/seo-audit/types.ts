/*
 * Shapes shared by the SEO audit engine (src/lib/seo-audit), its API route (app/api/seo-audit) and the
 * page that shows the report (components/seo-audit). Types only, so the client bundle pulls in nothing.
 */

/** fail: costs rankings or visibility; warn: worth fixing; pass: done right; info: context, not scored. */
export type Severity = "fail" | "warn" | "pass" | "info";

export type CategoryKey = "indexing" | "content" | "technical" | "performance" | "links" | "images" | "structured" | "social";

export interface Finding {
  id: string;
  category: CategoryKey;
  severity: Severity;
  /** What was found, as a short sentence. */
  title: string;
  /** Why it matters, in plain words. */
  detail: string;
  /** What to do about it. Absent on passes. */
  fix?: string;
  /** How much the check counts within its category (1–10). */
  weight: number;
  /** Stops the page appearing in search at all; caps the overall score. */
  critical?: boolean;
  /** Examples (URLs, tags, values), at most a handful. */
  evidence?: string[];
}

export interface CategoryScore {
  key: CategoryKey;
  label: string;
  /** 0–100, or null when nothing in the category was scored. */
  score: number | null;
  counts: Record<Exclude<Severity, "info">, number>;
}

export interface RedirectHop {
  url: string;
  status: number;
}

/** The page at a glance: what a search engine reads from it. */
export interface PageFacts {
  finalUrl: string;
  status: number;
  redirects: RedirectHop[];
  contentType: string | null;
  title: string | null;
  description: string | null;
  canonical: string | null;
  robots: string | null;
  lang: string | null;
  h1: string[];
  headings: { level: number; text: string }[];
  wordCount: number;
  internalLinks: number;
  externalLinks: number;
  images: number;
  imagesWithoutAlt: number;
  structuredDataTypes: string[];
  htmlBytes: number;
  transferBytes: number;
  responseMs: number;
  compression: string | null;
  server: string | null;
}

export interface Metric {
  key: string;
  label: string;
  /** Formatted, e.g. "2.1 s" or "0.04". */
  display: string;
  rating: "good" | "average" | "poor" | null;
}

export interface PerformanceReport {
  strategy: "mobile";
  /** Lighthouse category scores, 0–100. */
  scores: { performance: number | null; accessibility: number | null; bestPractices: number | null; seo: number | null };
  /** Lab metrics from this run. */
  lab: Metric[];
  /** Chrome UX Report field data for this URL or origin (real visitors, 28 days), when Google has enough. */
  field: { scope: "url" | "origin"; overall: "good" | "average" | "poor" | null; metrics: Metric[] } | null;
  /** Lighthouse opportunities and diagnostics that failed, biggest first. */
  opportunities: { title: string; savings: string | null }[];
}

export interface AuditReport {
  requestedUrl: string;
  finalUrl: string;
  /** ISO time the audit ran. */
  auditedAt: string;
  score: number;
  categories: CategoryScore[];
  findings: Finding[];
  facts: PageFacts;
}

/** The API streams these as newline-delimited JSON. */
export type AuditEvent =
  | { type: "stage"; stage: AuditStage }
  | { type: "report"; report: AuditReport }
  /** PageSpeed results and the report rescored with them; or why they're missing. */
  | { type: "performance"; performance: PerformanceReport; report: AuditReport }
  | { type: "performance-unavailable"; reason: string }
  | { type: "error"; code: string; message: string }
  | { type: "done" };

export type AuditStage = "page" | "site" | "analyse" | "performance";
