import "server-only";
import { gunzipSync } from "node:zlib";
import { detectBlock } from "./challenge";
import { auditFindings, classifyLink, robotsState, schemaNodes, type LinkOutcome, type SampledPage, type SiteSignals } from "./checks";
import { crawlerAccess } from "./crawlers";
import { googleDirectives, keepsOut } from "./directives";
import { decodeBody, fetchFollowing, fetchOnce, FetchFailure, manners, type FetchResponse } from "./fetch";
import { readPage, type ParsedPage } from "./page";
import { BOT_TOKEN, Politeness, type RobotsAnswer } from "./politeness";
import { parseRobots } from "./robots";
import { scoreReport } from "./report";
import type { AuditReport, AuditStage, Blocked, PageFacts } from "./types";
import { checkUrl, withoutTracking } from "./url";

/*
 * Runs one audit: the page, then (in parallel) robots.txt, the sitemap and a spread of its URLs, the
 * http:// and www twins, a made-up address (does a missing page answer 404?), the canonical target,
 * the og:image, and a sample of the page's links, the first few internal ones read as pages so titles
 * and descriptions can be compared across the site; then the checks. Every fetch goes through ./fetch, which
 * refuses private addresses and any address with a "?", and asks ./politeness first (robots.txt, Crawl-delay, 429). Bounded throughout: sizes, timeouts and the number of links tested.
 * When bot protection answers instead of the page (./challenge), the page is not read: the site-wide
 * checks that could still be made are reported, and Google's speed data, when it comes, gives a
 * partial score (report.ts withPerformance, score.ts partialScore).
 */

const PAGE = { maxBytes: 5_000_000, timeoutMs: 15_000 };
const SMALL = { maxBytes: 2_048, timeoutMs: 6_000 };
const LINK_SAMPLE = { internal: 20, external: 10, concurrency: 6, timeoutMs: 6_000 };
/** Internal links read as pages (GET), not just checked. */
const PAGE_SAMPLE = { count: 8, maxBytes: 400_000 };
const SITEMAP_SAMPLE = 10;
const IMAGE_SAMPLE = 12;
const RETRY_AFTER_MS = 1_500;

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

/**
 * Runs `work` over the items, `size` at a time. With `until` (a performance.now() deadline), no new item
 * starts after it, so a site that is slow on every request can't hold the audit up: the items done by
 * then are returned, in order, and the rest are left out.
 */
async function pool<T, R>(items: T[], size: number, work: (item: T) => Promise<R>, until?: number): Promise<R[]> {
  const results: (R | undefined)[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length && (until === undefined || performance.now() < until)) {
        const index = next++;
        results[index] = await work(items[index]);
      }
    }),
  );
  return results.filter((r): r is R => r !== undefined);
}

/** How long the optional site-wide sampling may keep starting requests (requests already running finish). */
const SAMPLING_BUDGET_MS = 20_000;

interface LinkResult {
  status: number | null;
  outcome: LinkOutcome;
  /** Reached through at least one redirect. */
  redirected: boolean;
  /** Where the redirects ended. */
  finalUrl: string | null;
  contentType: string | null;
  /** Content-Length, when the server sent one. */
  bytes?: number;
}

async function checkLink(url: string): Promise<LinkResult> {
  const target = checkUrl(new URL(url));
  if (!target.ok) return { status: null, outcome: "unknown", redirected: false, finalUrl: null, contentType: null };
  const judge = ({ response, hops }: Awaited<ReturnType<typeof fetchFollowing>>): LinkResult => ({
    status: response.status,
    outcome: classifyLink(response.status, null, detectBlock(response.status, response.headers, "")?.kind === "challenge"),
    redirected: hops.length > 0,
    finalUrl: response.url,
    contentType: response.headers["content-type"] ?? null,
    ...(Number(response.headers["content-length"]) > 0 ? { bytes: Number(response.headers["content-length"]) } : {}),
  });
  try {
    const head = await fetchFollowing(target.url, { method: "HEAD", maxBytes: 0, timeoutMs: LINK_SAMPLE.timeoutMs, maxHops: 5 });
    // Some servers refuse HEAD (400, 405, 501) or answer it differently (403, 404 from CDNs): retry with GET.
    if (![400, 403, 404, 405, 501].includes(head.response.status)) return judge(head);
    return judge(await fetchFollowing(target.url, { ...SMALL, timeoutMs: LINK_SAMPLE.timeoutMs, maxHops: 5 }));
  } catch (error) {
    return { status: null, outcome: classifyLink(null, error instanceof FetchFailure ? error.code : null), redirected: false, finalUrl: null, contentType: null };
  }
}

/**
 * Reads an internal page the way the audited one was read, keeping what is compared across pages. A
 * page that bot protection answered for is not read (and its link outcome says so).
 */
async function samplePage(url: string): Promise<LinkResult & { page: SampledPage | null }> {
  const target = checkUrl(new URL(url));
  if (!target.ok) return { status: null, outcome: "unknown", redirected: false, finalUrl: null, contentType: null, page: null };
  try {
    const { response, hops } = await fetchFollowing(target.url, { maxBytes: PAGE_SAMPLE.maxBytes, timeoutMs: LINK_SAMPLE.timeoutMs, maxHops: 5 });
    const html = isHtml(response) ? decodeBody(response) : null;
    const block = detectBlock(response.status, response.headers, html ?? "");
    const result = {
      status: response.status,
      outcome: classifyLink(response.status, null, block?.kind === "challenge"),
      redirected: hops.length > 0,
      finalUrl: response.url,
      contentType: response.headers["content-type"] ?? null,
    };
    if (block || html === null || response.status >= 300) return { ...result, page: null };
    const parsed = readPage(html, response.url);
    return {
      ...result,
      page: {
        url: response.url,
        title: parsed.titles[0] || null,
        description: parsed.descriptions[0] || null,
        h1: parsed.headings.find((h) => h.level === 1)?.text || null,
        canonical: parsed.canonicals[0] || null,
        noindex: keepsOut(googleDirectives(parsed.robotsMeta, response.robotsHeaders)),
      },
    };
  } catch (error) {
    return { status: null, outcome: classifyLink(null, error instanceof FetchFailure ? error.code : null), redirected: false, finalUrl: null, contentType: null, page: null };
  }
}

/**
 * Checks an image without the "?" part of its address, which our checker never sends (fetch.ts): photo.jpg?v=3
 * is photo.jpg. Loading proves the image is there. A failure proves nothing, as the missing part may be why,
 * and its size may not be the size visitors get, so neither is reported.
 */
async function checkImage(url: string): Promise<LinkResult> {
  const bare = new URL(url);
  if (!bare.search) return checkLink(url);
  const unknown: LinkResult = { status: null, outcome: "unknown", redirected: false, finalUrl: null, contentType: null };
  if (!/\.(avif|webp|jpe?g|png|gif|svg|ico)$/i.test(bare.pathname)) return unknown;
  bare.search = "";
  const result = await checkLink(bare.href);
  return result.outcome === "ok" && /^image\//i.test(result.contentType ?? "image/") ? { ...result, bytes: undefined } : unknown;
}

function linkSample(page: ParsedPage, pageUrl: string): { url: string; internal: boolean }[] {
  const seen = new Set<string>([pageUrl]);
  const pick = (internal: boolean, limit: number) =>
    page.links
      // Cloudflare's /cdn-cgi/ links (email protection, challenge pages) are rewritten by its script: not real pages.
      .filter((l) => l.url && l.internal === internal && !/\bnofollow\b/.test(l.rel) && !new URL(l.url).pathname.startsWith("/cdn-cgi/"))
      .map((l) => l.url as string)
      // Never opened (fetch.ts), so the sample goes to links that can be.
      .filter((u) => !new URL(u).search)
      .filter((u) => !seen.has(u) && seen.add(u))
      .slice(0, limit)
      .map((url) => ({ url, internal }));
  return [...pick(true, LINK_SAMPLE.internal), ...pick(false, LINK_SAMPLE.external)];
}

function xmlEscape(text: string) {
  return text.replace(/&/g, "&amp;");
}

async function readSitemap(candidates: { url: string; source: "robots" | "default" }[], pageUrl: string): Promise<{ sitemap: SiteSignals["sitemap"]; xml: string | null }> {
  const found = await readSitemapSignal(candidates, pageUrl);
  return { sitemap: found?.signal ?? null, xml: found?.xml ?? null };
}

async function readSitemapSignal(candidates: { url: string; source: "robots" | "default" }[], pageUrl: string): Promise<{ signal: NonNullable<SiteSignals["sitemap"]>; xml: string | null } | null> {
  for (const candidate of candidates) {
    const target = checkUrl(new URL(candidate.url));
    if (!target.ok) continue;
    const fetched = await fetchFollowing(target.url, { maxBytes: 10_000_000, timeoutMs: 10_000, maxHops: 3, accept: "application/xml,text/xml;q=0.9,*/*;q=0.5", purpose: "page" }).catch((error: unknown) =>
      error instanceof FetchFailure && error.code === "query" ? ("query" as const) : null,
    );
    // It is there, at an address our checker never opens (fetch.ts): not the same as missing.
    if (fetched === "query") return { signal: { url: candidate.url, status: null, kind: "unreachable", urlCount: 0, listsPage: null, source: candidate.source }, xml: null };
    if (!fetched) continue;
    // A refusal or challenge says nothing about whether the sitemap exists; a 404 says it doesn't.
    if (detectBlock(fetched.response.status, fetched.response.headers, fetched.response.status >= 400 ? decodeBody(fetched.response) : "") || fetched.response.status === 401) {
      return { signal: { url: candidate.url, status: fetched.response.status, kind: "unreachable", urlCount: 0, listsPage: null, source: candidate.source }, xml: null };
    }
    if (fetched.response.status >= 400) continue;
    let body = fetched.response.body;
    if (body[0] === 0x1f && body[1] === 0x8b) {
      try {
        body = gunzipSync(body, { maxOutputLength: 50_000_000 });
      } catch {
        return { signal: { url: candidate.url, status: fetched.response.status, kind: "invalid", urlCount: 0, listsPage: null, source: candidate.source }, xml: null };
      }
    }
    const xml = body.toString("utf8");
    const base = { url: candidate.url, status: fetched.response.status, source: candidate.source };
    if (/<sitemapindex[\s>]/i.test(xml)) return { signal: { ...base, kind: "index", urlCount: (xml.match(/<sitemap[\s>]/gi) ?? []).length, listsPage: null }, xml };
    if (/<urlset[\s>]/i.test(xml)) {
      // The page as entered and without tracking parameters, each with and without a trailing slash.
      const forms = [...new Set([pageUrl, withoutTracking(new URL(pageUrl)).href])];
      const variants = forms.flatMap((u) => [u, u.endsWith("/") ? u.slice(0, -1) : `${u}/`]).map((u) => `<loc>${xmlEscape(u)}</loc>`);
      const compact = xml.replace(/<loc>\s+|\s+<\/loc>/g, (m) => m.trim());
      return { signal: { ...base, kind: "urlset", urlCount: (xml.match(/<url[\s>]/gi) ?? []).length, listsPage: variants.some((v) => compact.includes(v)) }, xml };
    }
    return { signal: { ...base, kind: "invalid", urlCount: 0, listsPage: null }, xml };
  }
  return null;
}

const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));

/** A URL that parses and that checkUrl accepts (public web address), else null. */
function publicUrl(value: string): URL | null {
  try {
    const target = checkUrl(new URL(value));
    return target.ok ? target.url : null;
  } catch {
    return null;
  }
}

/** A spread of page URLs from the sitemap (from its first child sitemap when it is an index). */
async function sitemapUrls(sitemap: SiteSignals["sitemap"], xml: string | null, pageUrl: string): Promise<string[]> {
  if (!sitemap || !xml) return [];
  let urls = sitemap.kind === "urlset" ? locs(xml) : [];
  if (sitemap.kind === "index") {
    const child = locs(xml).map(publicUrl).find((u): u is URL => u !== null && !u.search);
    const fetched = child ? await settle(fetchFollowing(child, { maxBytes: 10_000_000, timeoutMs: 8_000, maxHops: 3, accept: "application/xml,text/xml;q=0.9,*/*;q=0.5", purpose: "page" })) : null;
    if (fetched && fetched.response.status < 300) {
      let body: Buffer | null = fetched.response.body;
      if (body[0] === 0x1f && body[1] === 0x8b) {
        try {
          body = gunzipSync(body, { maxOutputLength: 50_000_000 });
        } catch {
          body = null;
        }
      }
      const childXml = body?.toString("utf8") ?? "";
      if (/<urlset[\s>]/i.test(childXml)) urls = locs(childXml);
    }
  }
  urls = urls.filter((u) => u !== pageUrl && publicUrl(u)?.search === "");
  if (urls.length <= SITEMAP_SAMPLE) return urls;
  const step = urls.length / SITEMAP_SAMPLE;
  return Array.from({ length: SITEMAP_SAMPLE }, (_, i) => urls[Math.floor(i * step)]);
}

/**
 * What a made-up address on the site answers: a real 404, or a soft 404 (200 for a page that doesn't
 * exist). Null when bot protection answered, since that says nothing about the site's own 404s.
 */
async function probeMissing(origin: string): Promise<SiteSignals["missingPage"]> {
  const url = `${origin}/seo-audit-missing-${Math.random().toString(36).slice(2, 10)}`;
  const fetched = await settle(fetchFollowing(new URL(url), { maxBytes: PAGE_SAMPLE.maxBytes, timeoutMs: 6_000, maxHops: 4 }));
  if (!fetched) return null;
  const { response } = fetched;
  const html = isHtml(response) ? decodeBody(response) : null;
  if (detectBlock(response.status, response.headers, html ?? "")) return null;
  const parsed = html === null || response.status >= 300 ? null : readPage(html, response.url);
  return { url, status: response.status, finalUrl: response.url, title: parsed?.titles[0] || null, h1: parsed?.headings.find((h) => h.level === 1)?.text || null };
}

/** The page named as canonical, when it is another URL: does it answer, and is it indexable? */
async function readCanonical(page: ParsedPage, linkHeader: string | undefined, finalUrl: URL): Promise<SiteSignals["canonicalTarget"]> {
  const raw = page.canonicals.find(Boolean) ?? /<([^>]+)>\s*;\s*rel="?canonical"?/i.exec(linkHeader ?? "")?.[1];
  if (!raw) return null;
  let canonical: URL;
  try {
    canonical = new URL(raw, finalUrl);
  } catch {
    return null;
  }
  canonical.hash = "";
  // A canonical that only drops tracking parameters names this same page.
  if (canonical.href === finalUrl.href || canonical.href === withoutTracking(finalUrl).href || !/^https?:$/.test(canonical.protocol)) return null;
  const sampled = await samplePage(canonical.href);
  return { url: canonical.href, status: sampled.status, outcome: sampled.outcome, redirected: sampled.redirected, noindex: sampled.page?.noindex ?? false };
}

async function readOgImage(page: ParsedPage, finalUrl: URL): Promise<SiteSignals["ogImage"]> {
  const raw = page.social["og:image"];
  if (!raw) return null;
  let image: URL;
  try {
    image = new URL(raw, finalUrl);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(image.protocol)) return null;
  const result = await checkImage(image.href);
  return { url: image.href, status: result.status, outcome: result.outcome, contentType: result.contentType };
}

/** Images on the page, resolved, for a status and size check (inline data: images left out). */
function imageSample(page: ParsedPage, finalUrl: URL): string[] {
  const urls = new Set<string>();
  for (const image of page.images) {
    if (!image.src || /^data:/i.test(image.src)) continue;
    try {
      const resolved = new URL(image.src, finalUrl);
      if (/^https?:$/.test(resolved.protocol)) urls.add(resolved.href);
    } catch {
      // A malformed src: nothing to fetch.
    }
    if (urls.size >= IMAGE_SAMPLE) break;
  }
  return [...urls];
}

/**
 * Other addresses that may serve this same page: index files it links to for its own directory
 * (/index.html beside /), and the address with or without its trailing slash. Each should redirect
 * here or name this page as canonical; otherwise the page has duplicates.
 */
function urlVariants(page: ParsedPage, finalUrl: URL): string[] {
  const variants = new Set<string>();
  const dir = finalUrl.pathname.replace(/[^/]*$/, "");
  for (const link of page.links) {
    if (!link.url || !link.internal) continue;
    const target = new URL(link.url);
    if (!target.search && target.host === finalUrl.host && target.pathname.replace(/[^/]*$/, "") === dir && /\/index\.(html?|php|asp|aspx|shtml|jsp)$/i.test(target.pathname) && target.href !== finalUrl.href) {
      variants.add(target.href);
    }
  }
  if (finalUrl.pathname !== "/" && !/\.[a-z0-9]{2,5}$/i.test(finalUrl.pathname)) {
    const toggled = new URL(finalUrl.href);
    toggled.pathname = finalUrl.pathname.endsWith("/") ? finalUrl.pathname.slice(0, -1) : `${finalUrl.pathname}/`;
    variants.add(toggled.href);
  }
  return [...variants].slice(0, 3);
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

/** A site's robots.txt for our own use (politeness.ts). */
async function robotsFor(origin: string): Promise<RobotsAnswer> {
  try {
    const { response } = await fetchFollowing(new URL(`${origin}/robots.txt`), { maxBytes: 512_000, timeoutMs: 5_000, maxHops: 4, accept: "text/plain,*/*;q=0.5", purpose: "robots" });
    if (response.status === 429 || response.status >= 500) return "unread";
    return response.status < 300 ? parseRobots(decodeBody(response)) : null;
  } catch (error) {
    // No such domain: let the request itself find that out, so a dead link is still reported as dead.
    return error instanceof FetchFailure && error.code === "dns" ? null : "unread";
  }
}

/** Stands in for the page when robots.txt asks us not to read it: no request was made. */
const unrequested = (url: string): FetchResponse => ({ url, status: 0, headers: {}, robotsHeaders: [], body: Buffer.alloc(0), truncated: false, transferBytes: 0, ttfbMs: 0, totalMs: 0 });

/** Audits the page at `target`, obeying the robots.txt of every site it asks. */
export function runAudit(target: URL, onStage: (stage: AuditStage) => void): Promise<AuditReport> {
  const polite = new Politeness(robotsFor);
  return manners.run(polite, () => audit(target, onStage, polite));
}

async function audit(target: URL, onStage: (stage: AuditStage) => void, polite: Politeness): Promise<AuditReport> {
  onStage("page");
  let main: Awaited<ReturnType<typeof fetchFollowing>>;
  let disallowed = false;
  try {
    main = await fetchFollowing(target, PAGE);
    // One server error may be a hiccup, and it would cap the score: ask again before calling it a fault.
    if (main.response.status >= 500 && !detectBlock(main.response.status, main.response.headers, "")) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
      main = (await settle(fetchFollowing(target, PAGE))) ?? main;
    }
  } catch (error) {
    if (!(error instanceof FetchFailure)) throw new AuditError("network", "The site could not be reached.");
    if (error.code !== "disallowed") throw new AuditError(error.code, error.message);
    disallowed = true;
    main = { response: unrequested(error.url ?? target.href), hops: [] };
  }
  const { response, hops } = main;
  const finalUrl = new URL(response.url);
  const html = isHtml(response) ? decodeBody(response) : null;
  const blocked: Blocked | null = disallowed
    ? { kind: "disallowed", provider: null, status: 0, evidence: [`robots.txt on ${finalUrl.host} disallows ${finalUrl.pathname} for ${BOT_TOKEN}`] }
    : detectBlock(response.status, response.headers, html ?? "");
  // A challenge page is not the page: never read it as content.
  const page = html !== null && !blocked ? readPage(html, finalUrl.href) : null;

  onStage("site");
  const origin = finalUrl.origin;
  const robotsUrl = `${origin}/robots.txt`;
  const twin = twinHost(finalUrl.hostname);

  const robotsPromise = settle(fetchFollowing(new URL(robotsUrl), { maxBytes: 512_000, timeoutMs: 6_000, maxHops: 4, accept: "text/plain,*/*;q=0.5", purpose: "robots" }));
  const httpPromise =
    finalUrl.protocol === "https:" ? settle(fetchOnce(new URL(`http://${finalUrl.host}${finalUrl.pathname}${finalUrl.search}`), { ...SMALL, purpose: "page" })) : Promise.resolve(null);
  const twinPromise = twin ? settle(fetchFollowing(new URL(`${finalUrl.protocol}//${twin}/`), { ...SMALL, maxHops: 4, purpose: "page" })) : Promise.resolve(null);
  const sample = page ? linkSample(page, finalUrl.href) : [];
  const toRead = new Set(sample.filter((l) => l.internal).slice(0, PAGE_SAMPLE.count).map((l) => l.url));
  const samplingUntil = performance.now() + SAMPLING_BUDGET_MS;
  polite.sampleUntil = samplingUntil;
  const linksPromise = pool(sample, LINK_SAMPLE.concurrency, async (link) => ({ ...link, ...(toRead.has(link.url) ? await samplePage(link.url) : { ...(await checkLink(link.url)), page: null }) }), samplingUntil);
  const missingPromise = page ? probeMissing(origin) : Promise.resolve(null);
  const canonicalPromise = page ? readCanonical(page, response.headers.link, finalUrl) : Promise.resolve(null);
  const ogImagePromise = page ? readOgImage(page, finalUrl) : Promise.resolve(null);
  const imagesPromise = pool(page ? imageSample(page, finalUrl) : [], LINK_SAMPLE.concurrency, async (url) => {
    const { status, outcome, contentType, bytes } = await checkImage(url);
    return { url, status, outcome, contentType, bytes: bytes ?? null };
  }, samplingUntil);
  const variantsPromise = pool(page ? urlVariants(page, finalUrl) : [], 3, async (url) => {
    const sampled = await samplePage(url);
    return { url, status: sampled.status, outcome: sampled.outcome, redirected: sampled.redirected, finalUrl: sampled.page?.url ?? null, canonical: sampled.page?.canonical ?? null };
  }, samplingUntil);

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

  const sitemapSamplePromise = sitemapPromise.then(async ({ sitemap, xml }) => {
    const urls = page ? await sitemapUrls(sitemap, xml, finalUrl.href) : [];
    return pool(urls, LINK_SAMPLE.concurrency, async (url) => {
      const { status, outcome, redirected } = await checkLink(url);
      return { url, status, outcome, redirected };
    }, samplingUntil);
  });

  const [httpResponse, twinFetched, linkResults, { sitemap }, sitemapSample, missingPage, canonicalTarget, ogImage, images, variants] = await Promise.all([
    httpPromise,
    twinPromise,
    linksPromise,
    sitemapPromise,
    sitemapSamplePromise,
    missingPromise,
    canonicalPromise,
    ogImagePromise,
    imagesPromise,
    variantsPromise,
  ]);
  const linkChecks = linkResults.map((r) => ({ url: r.url, internal: r.internal, status: r.status, outcome: r.outcome, redirected: r.redirected, finalUrl: r.finalUrl }));
  const pages = linkResults.flatMap((r) => (r.page ? [r.page] : []));

  onStage("analyse");
  const site: SiteSignals = {
    robots: { url: robotsUrl, status: robotsFetched?.response.status ?? null, text: robotsText, ...(robotsBlocked ? { blocked: true } : {}) },
    sitemap,
    http: httpResponse ? { status: httpResponse.status, location: httpResponse.headers.location ?? null } : null,
    twin: twin ? { host: twin, status: twinFetched?.response.status ?? null, finalUrl: twinFetched?.response.url ?? null } : null,
    linkChecks,
    pages,
    missingPage,
    canonicalTarget,
    ogImage,
    sitemapSample,
    images,
    variants,
  };
  const fetched = {
    requestedUrl: target.href,
    finalUrl: finalUrl.href,
    status: response.status,
    headers: response.headers,
    robotsHeaders: response.robotsHeaders,
    redirects: hops,
    htmlBytes: response.body.length,
    transferBytes: response.transferBytes,
    truncated: response.truncated,
    ttfbMs: response.ttfbMs,
    certificateExpires: response.certificateExpires ?? null,
    blocked,
  };
  const scored = scoreReport(auditFindings(fetched, page, site), blocked ?? undefined);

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
    robots: [...(page?.robotsMeta ?? []), ...response.robotsHeaders].join("; ") || null,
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
    ...scored,
    ...(blocked ? { blocked } : {}),
    crawlers: crawlerAccess(site.robots.text !== null ? parseRobots(site.robots.text) : null, robotsState(site), finalUrl.pathname + finalUrl.search),
    facts,
  };
}
