/*
 * Shapes shared by the SEO audit engine (src/lib/seo-audit), its API route (app/api/seo-audit) and the
 * page that shows the report (components/seo-audit). Types only, so the client bundle pulls in nothing.
 */

/**
 * fail: a confirmed problem (search engines or visitors are affected now); warn: a recommendation worth
 * acting on; pass: done right; info: an observation, not scored; unverified: we could not check it, so
 * it is neither credited nor held against the page.
 */
export type Severity = "fail" | "warn" | "pass" | "info" | "unverified";

/** "access" (search engines and AI assistants) is reported but never scored. */
export type CategoryKey = "indexing" | "content" | "technical" | "performance" | "links" | "images" | "structured" | "social" | "access";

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
  /** Confirmed to stop Google reading or indexing the page; caps the overall score. */
  critical?: boolean;
  /**
   * May keep the page out of Google's results, but we can't confirm that it does (a canonical naming
   * another page, a robots.txt we couldn't read). Never caps the score; the report won't call the page
   * "Good" or "Excellent" while one stands (verdict, lib/seo-audit/score.ts).
   */
  doubt?: boolean;
  /** Examples (URLs, tags, values), at most a handful. */
  evidence?: string[];
}

export interface CategoryScore {
  key: CategoryKey;
  label: string;
  /** 0–100, or null when nothing in the category was scored. */
  score: number | null;
  counts: Record<"pass" | "warn" | "fail", number>;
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
  /** Lighthouse SEO audits this page fails, e.g. uncrawlable links. */
  seoIssues?: { id: string; title: string }[];
  /** Every Lighthouse SEO audit that gave an answer, in plain words (lib/seo-audit/google-checks.ts). */
  seoChecks?: GoogleCheck[];
  /**
   * What Lighthouse says may keep the rendered page out of search (its is-crawlable audit), null when it
   * found nothing. Absent when the audit didn't run or complete, which says nothing either way.
   */
  indexing?: RenderedIndexing | null;
  /** Lighthouse met bot protection instead of the page: no lab scores, only real visitors' data. */
  labBlocked?: boolean;
}

/** One Lighthouse SEO audit as a plain statement. */
export interface GoogleCheck {
  id: string;
  passed: boolean;
  title: string;
}

/** Lighthouse's is-crawlable audit on the rendered page, when it reports a restriction. */
export interface RenderedIndexing {
  /** The address of the page it ended on: a script can move the browser to another one. */
  url: string | null;
  /** The content of the robots or googlebot meta tags that block indexing once scripts have run. */
  meta: { name: string; content: string }[];
  /** Other restrictions it names: a header, a robots.txt line, or Googlebot being blocked alone. */
  other: string[];
}

/** A cap that held the score down: its limit, why, and the titles of the findings that set it off. */
export interface ScoreCap {
  limit: number;
  reason: string;
  causes: string[];
}

/** Bot protection or a refusal answered instead of the page: what we saw, so the report can say so. */
export interface Blocked {
  /** "challenge": a bot check (JavaScript or CAPTCHA); "refused": 403 or a WAF block page; "rate-limited": 429; "unavailable": 503 with Retry-After (busy, come back later); "disallowed": robots.txt asks our checker not to read it, so we didn't (status 0). */
  kind: "disallowed" | "challenge" | "refused" | "rate-limited" | "unavailable";
  /** The service that answered, when its signature is recognisable (Cloudflare, Vercel, …). */
  provider: string | null;
  status: number;
  /** The headers or page text that identified it. */
  evidence: string[];
}

/** What robots.txt says to one search engine's or AI assistant's crawler about this page. */
export interface CrawlerAccess {
  token: string;
  provider: string;
  /** search: finds pages to show and cite; user: fetches a page when a person asks; training: model training only. */
  role: "search" | "user" | "training";
  /** What the crawler serves, in plain words. */
  purpose: string;
  /** allowed or blocked by robots.txt; none: no robots.txt (everything allowed); unknown: robots.txt could not be read. */
  robots: "allowed" | "blocked" | "none" | "unknown";
  /** The deciding rule, when one matched. */
  rule: string | null;
  /** What the provider documents about robots.txt for this agent, when it is not simply "obeys". */
  note?: string;
}

export interface AuditReport {
  requestedUrl: string;
  finalUrl: string;
  /** ISO time the audit ran. */
  auditedAt: string;
  /**
   * 0–100. When the page itself could not be read (blocked): a partial score once Google's speed data is
   * in, else null. Null too when the address isn't a web page (a PDF, say).
   */
  score: number | null;
  /** Set when bot protection or a refusal answered instead of the page. */
  blocked?: Blocked;
  /** Set when a cap held the score below what the categories average (lib/seo-audit/score.ts). */
  capped?: ScoreCap;
  /** robots.txt permissions for search engines and AI assistants, for this page. */
  crawlers: CrawlerAccess[];
  categories: CategoryScore[];
  findings: Finding[];
  facts: PageFacts;
}

/** The API streams these as newline-delimited JSON. */
export type AuditEvent =
  /** The report that follows was made earlier, at this ISO time, and the website was not visited again. */
  | { type: "saved"; at: string }
  | { type: "stage"; stage: AuditStage }
  | { type: "report"; report: AuditReport }
  /** PageSpeed results and the report rescored with them; or why they're missing. */
  | { type: "performance"; performance: PerformanceReport; report: AuditReport }
  | { type: "performance-unavailable"; reason: string }
  | { type: "error"; code: string; message: string }
  | { type: "done" };

export type AuditStage = "page" | "site" | "analyse" | "performance";
