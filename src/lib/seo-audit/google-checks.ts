import type { GoogleCheck } from "./types";

/*
 * Lighthouse's SEO audits as plain statements, passed and failed alike. Google's test often gets into
 * a page whose bot protection turns our checker away, so on those reports this list stands in for the
 * checks we couldn't make. It explains the Lighthouse SEO score and is never scored itself.
 */

const LABELS: Record<string, { pass: string; fail: string }> = {
  "is-crawlable": { pass: "Search engines are allowed to list this page", fail: "Something on the page may stop search engines listing it" },
  "http-status-code": { pass: "The page loads without an error", fail: "The page answers with an error" },
  "document-title": { pass: "The page has a title", fail: "The page has no title" },
  "meta-description": { pass: "The page has a description for search results", fail: "The page has no description for search results" },
  "link-text": { pass: "Links say where they go", fail: "Some links don’t say where they go" },
  "crawlable-anchors": { pass: "Google can follow the links", fail: "Google can’t follow some of the links" },
  "image-alt": { pass: "Images have descriptions", fail: "Some images have no description" },
  "robots-txt": { pass: "robots.txt is valid", fail: "robots.txt has errors" },
  canonical: { pass: "The main version of the page is marked correctly", fail: "The main version of the page isn’t marked correctly" },
  hreflang: { pass: "Language versions are marked correctly", fail: "Language versions aren’t marked correctly" },
};
const ORDER = Object.keys(LABELS);

interface Lighthouse {
  categories?: Record<string, { auditRefs?: { id: string; weight?: number }[] }>;
  audits?: Record<string, { title?: string; score?: number | null }>;
}

/** The SEO audits that gave a clear answer, failures first. Ones that didn't apply or didn't run are left out. */
export function googleChecks(lighthouse: Lighthouse | undefined): GoogleCheck[] {
  const rank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);
  return (lighthouse?.categories?.seo?.auditRefs ?? [])
    .flatMap((ref): GoogleCheck[] => {
      const audit = lighthouse?.audits?.[ref.id];
      if (!((ref.weight ?? 0) > 0) || (audit?.score !== 0 && audit?.score !== 1)) return [];
      const passed = audit.score === 1;
      return [{ id: ref.id, passed, title: LABELS[ref.id]?.[passed ? "pass" : "fail"] ?? audit.title ?? ref.id }];
    })
    .sort((a, b) => Number(a.passed) - Number(b.passed) || rank(a.id) - rank(b.id));
}
