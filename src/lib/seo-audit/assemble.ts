import { auditFindings, robotsState, schemaNodes, type FetchedPage, type SiteSignals } from "./checks";
import { crawlerAccess } from "./crawlers";
import type { ParsedPage } from "./page";
import { scoreReport } from "./report";
import { parseRobots } from "./robots";
import type { AuditReport, PageFacts } from "./types";

/** The report for a page, from what was fetched. Pure: every request was made before this (run.ts). */
export function assembleReport(fetched: FetchedPage, page: ParsedPage | null, site: SiteSignals): AuditReport {
  const scored = scoreReport(auditFindings(fetched, page, site), fetched.blocked ?? undefined);

  const schemaTypes = page
    ? page.jsonLd.flatMap((j) => schemaNodes(j.value)).flatMap((n) => [n["@type"]].flat().filter((t): t is string => typeof t === "string"))
    : [];
  const facts: PageFacts = {
    finalUrl: fetched.finalUrl,
    status: fetched.status,
    redirects: fetched.redirects,
    contentType: fetched.headers["content-type"] ?? null,
    title: page?.titles[0] ?? null,
    description: page?.descriptions[0] ?? null,
    canonical: page?.canonicals[0] ?? null,
    robots: [...(page?.robotsMeta ?? []), ...(fetched.robotsHeaders ?? [])].join("; ") || null,
    lang: page?.lang ?? null,
    h1: page?.headings.filter((h) => h.level === 1).map((h) => h.text) ?? [],
    headings: page?.headings.slice(0, 60) ?? [],
    wordCount: page?.wordCount ?? 0,
    internalLinks: page ? new Set(page.links.filter((l) => l.url && l.internal).map((l) => l.url)).size : 0,
    externalLinks: page ? new Set(page.links.filter((l) => l.url && !l.internal).map((l) => l.url)).size : 0,
    images: page?.images.length ?? 0,
    imagesWithoutAlt: page?.images.filter((i) => i.alt === null).length ?? 0,
    structuredDataTypes: [...new Set([...schemaTypes, ...(page?.microdataTypes ?? [])])],
    htmlBytes: fetched.htmlBytes,
    transferBytes: fetched.transferBytes,
    responseMs: fetched.ttfbMs,
    compression: fetched.headers["content-encoding"] ?? null,
    server: fetched.headers.server ?? null,
  };

  const finalUrl = new URL(fetched.finalUrl);
  return {
    requestedUrl: fetched.requestedUrl,
    finalUrl: fetched.finalUrl,
    auditedAt: new Date().toISOString(),
    ...scored,
    ...(fetched.blocked ? { blocked: fetched.blocked } : {}),
    crawlers: crawlerAccess(site.robots.text !== null ? parseRobots(site.robots.text) : null, robotsState(site), finalUrl.pathname + finalUrl.search),
    facts,
  };
}
