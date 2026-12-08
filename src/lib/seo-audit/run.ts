import "server-only";
import { gunzipSync } from "node:zlib";
import { detectBlock } from "./challenge";
import { auditFindings, classifyLink, performanceFindings, robotsState, schemaNodes, type LinkOutcome, type SiteSignals } from "./checks";
import { crawlerAccess } from "./crawlers";
import { decodeBody, fetchFollowing, fetchOnce, FetchFailure, type FetchResponse } from "./fetch";
import { readPage, type ParsedPage } from "./page";
import { parseRobots } from "./robots";
import { categoryScores, overallScore, prioritise } from "./score";
import type { AuditReport, AuditStage, PageFacts, PerformanceReport } from "./types";
import { checkUrl, withoutTracking } from "./url";

/*
 * Runs one audit: the page, then (in parallel) robots.txt, the sitemap, the http:// and www twins,
 * and a sample of the page's links; then the checks. Every fetch goes through ./fetch, which
 * refuses private addresses. Bounded throughout: sizes, timeouts and the number of links tested.
 * When bot protection answers instead of the page (./challenge), the page is not read and there is
 * no score: only the site-wide checks that could still be made are reported.
 */

const PAGE = { maxBytes: 5_000_000, timeoutMs: 15_000 };
const SMALL = { maxBytes: 2_048, timeoutMs: 6_000 };
const LINK_SAMPLE = { internal: 20, external: 10, concurrency: 6, timeoutMs: 6_000 };

const isHtml = (response: FetchResponse) => {
  const type = (response.headers["content-type"] ?? "").toLowerCase();
  return type.includes("html") || (!type && /^\s*</.test(response.body.subarray(0, 512).toString("latin1")));
};

async function settle<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch {
    return null;
  }
}

async function pool<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await work(items[index]);
      }
    }),
  );
  return results;
}

async function checkLink(url: string): Promise<{ status: number | null; outcome: LinkOutcome }> {
  const target = checkUrl(new URL(url));
  if (!target.ok) return { status: null, outcome: "unknown" };
  const judge = (response: FetchResponse) => ({ status: response.status, outcome: classifyLink(response.status, null, detectBlock(response.status, response.headers, "")?.kind === "challenge") });
  try {
    const head = await fetchFollowing(target.url, { method: "HEAD", maxBytes: 0, timeoutMs: LINK_SAMPLE.timeoutMs, maxHops: 5 });
    // Some servers refuse HEAD (400, 405, 501) or answer it differently (403, 404 from CDNs): retry with GET.
    if (![400, 403, 404, 405, 501].includes(head.response.status)) return judge(head.response);
    const get = await fetchFollowing(target.url, { ...SMALL, timeoutMs: LINK_SAMPLE.timeoutMs, maxHops: 5 });
    return judge(get.response);
  } catch (error) {
    return { status: null, outcome: classifyLink(null, error instanceof FetchFailure ? error.code : null) };
  }
}

function linkSample(page: ParsedPage, pageUrl: string): { url: string; internal: boolean }[] {
  const seen = new Set<string>([pageUrl]);
  const pick = (internal: boolean, limit: number) =>
    page.links
      .filter((l) => l.url && l.internal === internal && !/\bnofollow\b/.test(l.rel))
      .map((l) => l.url as string)
      .filter((u) => !seen.has(u) && seen.add(u))
      .slice(0, limit)
      .map((url) => ({ url, internal }));
  return [...pick(true, LINK_SAMPLE.internal), ...pick(false, LINK_SAMPLE.external)];
}

function xmlEscape(text: string) {
  return text.replace(/&/g, "&amp;");
}

async function readSitemap(candidates: { url: string; source: "robots" | "default" }[], pageUrl: string): Promise<SiteSignals["sitemap"]> {
  for (const candidate of candidates) {
    const target = checkUrl(new URL(candidate.url));
    if (!target.ok) continue;
    const fetched = await settle(fetchFollowing(target.url, { maxBytes: 10_000_000, timeoutMs: 10_000, maxHops: 3, accept: "application/xml,text/xml;q=0.9,*/*;q=0.5" }));
    if (!fetched) continue;
    // A refusal or challenge says nothing about whether the sitemap exists; a 404 says it doesn't.
    if (detectBlock(fetched.response.status, fetched.response.headers, fetched.response.status >= 400 ? decodeBody(fetched.response) : "") || fetched.response.status === 401) {
      return { url: candidate.url, status: fetched.response.status, kind: "unreachable", urlCount: 0, listsPage: null, source: candidate.source };
    }
    if (fetched.response.status >= 400) continue;
    let body = fetched.response.body;
    if (body[0] === 0x1f && body[1] === 0x8b) {
      try {
        body = gunzipSync(body, { maxOutputLength: 50_000_000 });
      } catch {
        return { url: candidate.url, status: fetched.response.status, kind: "invalid", urlCount: 0, listsPage: null, source: candidate.source };
      }
    }
    const xml = body.toString("utf8");
    const base = { url: candidate.url, status: fetched.response.status, source: candidate.source };
    if (/<sitemapindex[\s>]/i.test(xml)) return { ...base, kind: "index", urlCount: (xml.match(/<sitemap[\s>]/gi) ?? []).length, listsPage: null };
    if (/<urlset[\s>]/i.test(xml)) {
      // The page as entered and without tracking parameters, each with and without a trailing slash.
      const forms = [...new Set([pageUrl, withoutTracking(new URL(pageUrl)).href])];
      const variants = forms.flatMap((u) => [u, u.endsWith("/") ? u.slice(0, -1) : `${u}/`]).map((u) => `<loc>${xmlEscape(u)}</loc>`);
      const compact = xml.replace(/<loc>\s+|\s+<\/loc>/g, (m) => m.trim());
      return { ...base, kind: "urlset", urlCount: (xml.match(/<url[\s>]/gi) ?? []).length, listsPage: variants.some((v) => compact.includes(v)) };
    }
    return { ...base, kind: "invalid", urlCount: 0, listsPage: null };
  }
  return null;
}

function twinHost(host: string): string | null {
  if (host.startsWith("www.")) return host.slice(4);
  // Only bare registrable-looking domains (one dot, or a known two-part suffix) get a www twin.
  const labels = host.split(".");
  if (labels.length === 2 || (labels.length === 3 && /^(co|org|ac|gov|com|net)\.[a-z]{2}$/.test(labels.slice(1).join(".")))) return `www.${host}`;
  return null;
}

export class AuditError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function runAudit(target: URL, onStage: (stage: AuditStage) => void): Promise<AuditReport> {
  onStage("page");
  let main: Awaited<ReturnType<typeof fetchFollowing>>;
  try {
    main = await fetchFollowing(target, PAGE);
  } catch (error) {
    if (error instanceof FetchFailure) throw new AuditError(error.code, error.message);
    throw new AuditError("network", "The site could not be reached.");
  }
  const { response, hops } = main;
  const finalUrl = new URL(response.url);
  const html = isHtml(response) ? decodeBody(response) : null;
  const blocked = detectBlock(response.status, response.headers, html ?? "");
  // A challenge page is not the page: never read it as content.
  const page = html !== null && !blocked ? readPage(html, finalUrl.href) : null;

  onStage("site");
  const origin = finalUrl.origin;
  const robotsUrl = `${origin}/robots.txt`;
  const twin = twinHost(finalUrl.hostname);

  const robotsPromise = settle(fetchFollowing(new URL(robotsUrl), { maxBytes: 512_000, timeoutMs: 6_000, maxHops: 4, accept: "text/plain,*/*;q=0.5" }));
  const httpPromise =
    finalUrl.protocol === "https:" ? settle(fetchOnce(new URL(`http://${finalUrl.host}${finalUrl.pathname}${finalUrl.search}`), SMALL)) : Promise.resolve(null);
  const twinPromise = twin ? settle(fetchFollowing(new URL(`${finalUrl.protocol}//${twin}/`), { ...SMALL, maxHops: 4 })) : Promise.resolve(null);
  const sample = page ? linkSample(page, finalUrl.href) : [];
  const linksPromise = pool(sample, LINK_SAMPLE.concurrency, async (link) => ({ ...link, ...(await checkLink(link.url)) }));

  const robotsFetched = await robotsPromise;
  const robotsBlocked = robotsFetched ? detectBlock(robotsFetched.response.status, robotsFetched.response.headers, decodeBody(robotsFetched.response)) !== null : false;
  const robotsText = robotsFetched && robotsFetched.response.status < 300 && !robotsBlocked ? decodeBody(robotsFetched.response) : null;
  const declared = robotsText ? parseRobots(robotsText).sitemaps : [];
  const sitemapPromise = readSitemap(
    [...declared.slice(0, 2).map((url) => ({ url, source: "robots" as const })), ...(declared.length === 0 ? [{ url: `${origin}/sitemap.xml`, source: "default" as const }] : [])].filter((c) => {
      try {
        new URL(c.url);
        return true;
      } catch {
        return false;
      }
    }),
    finalUrl.href,
  );

  const [httpResponse, twinFetched, linkChecks, sitemap] = await Promise.all([httpPromise, twinPromise, linksPromise, sitemapPromise]);

  onStage("analyse");
  const site: SiteSignals = {
    robots: { url: robotsUrl, status: robotsFetched?.response.status ?? null, text: robotsText, ...(robotsBlocked ? { blocked: true } : {}) },
    sitemap,
    http: httpResponse ? { status: httpResponse.status, location: httpResponse.headers.location ?? null } : null,
    twin: twin ? { host: twin, status: twinFetched?.response.status ?? null, finalUrl: twinFetched?.response.url ?? null } : null,
    linkChecks,
  };
  const fetched = {
    requestedUrl: target.href,
    finalUrl: finalUrl.href,
    status: response.status,
    headers: response.headers,
    redirects: hops,
    htmlBytes: response.body.length,
    transferBytes: response.transferBytes,
    truncated: response.truncated,
    ttfbMs: response.ttfbMs,
    blocked,
  };
  const findings = prioritise(auditFindings(fetched, page, site));
  const categories = categoryScores(findings);

  const schemaTypes = page
    ? page.jsonLd.flatMap((j) => schemaNodes(j.value)).flatMap((n) => [n["@type"]].flat().filter((t): t is string => typeof t === "string"))
    : [];
  const facts: PageFacts = {
    finalUrl: finalUrl.href,
    status: response.status,
    redirects: hops,
    contentType: response.headers["content-type"] ?? null,
    title: page?.titles[0] ?? null,
    description: page?.descriptions[0] ?? null,
    canonical: page?.canonicals[0] ?? null,
    robots: [...(page?.robotsMeta ?? []), ...(response.headers["x-robots-tag"] ? [response.headers["x-robots-tag"]] : [])].join("; ") || null,
    lang: page?.lang ?? null,
    h1: page?.headings.filter((h) => h.level === 1).map((h) => h.text) ?? [],
    headings: page?.headings.slice(0, 60) ?? [],
    wordCount: page?.wordCount ?? 0,
    internalLinks: page ? new Set(page.links.filter((l) => l.url && l.internal).map((l) => l.url)).size : 0,
    externalLinks: page ? new Set(page.links.filter((l) => l.url && !l.internal).map((l) => l.url)).size : 0,
    images: page?.images.length ?? 0,
    imagesWithoutAlt: page?.images.filter((i) => i.alt === null).length ?? 0,
    structuredDataTypes: [...new Set([...schemaTypes, ...(page?.microdataTypes ?? [])])],
    htmlBytes: response.body.length,
    transferBytes: response.transferBytes,
    responseMs: response.ttfbMs,
    compression: response.headers["content-encoding"] ?? null,
    server: response.headers.server ?? null,
  };

  return {
    requestedUrl: target.href,
    finalUrl: finalUrl.href,
    auditedAt: new Date().toISOString(),
    score: blocked ? null : overallScore(categories, findings),
    ...(blocked ? { blocked } : {}),
    crawlers: crawlerAccess(site.robots.text !== null ? parseRobots(site.robots.text) : null, robotsState(site), finalUrl.pathname + finalUrl.search),
    categories,
    findings,
    facts,
  };
}

/** The report with PageSpeed Insights folded in: its findings added and every score recomputed. */
export function withPerformance(report: AuditReport, performance: PerformanceReport): AuditReport {
  const findings = prioritise([...report.findings.filter((f) => f.category !== "performance"), ...performanceFindings(performance)]);
  const categories = categoryScores(findings);
  return { ...report, findings, categories, score: report.blocked ? null : overallScore(categories, findings) };
}
