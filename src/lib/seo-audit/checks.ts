import { crawlerAccess } from "./crawlers";
import { expiry, googleDirectives, keepsOut } from "./directives";
import type { ParsedPage } from "./page";
import { BOT_TOKEN } from "./politeness";
import { isAllowed, parseRobots, type Robots } from "./robots";
import { RETIRED, richResultGaps } from "./schema-rules";
import type { Blocked, CategoryKey, CrawlerAccess, Finding, PerformanceReport, RedirectHop, Severity } from "./types";
import { trackingParams, withoutTracking } from "./url";

/*
 * Every check the audit makes, as one pure function from what was fetched to a list of findings.
 * Thresholds follow Google Search Central's guidance where it gives one; elsewhere they are common
 * practice, and the wording says "usually" rather than claiming a rule. Severity says how sure we are:
 * fail is a confirmed problem, warn a recommendation, info an observation, unverified a check we could
 * not complete. Every id here has an entry on the methodology page (lib/seo-audit/methodology.ts).
 * Pure, so tests run it directly.
 */

export interface FetchedPage {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  /** Each X-Robots-Tag line as sent (lib/seo-audit/fetch.ts). */
  robotsHeaders?: string[];
  redirects: RedirectHop[];
  htmlBytes: number;
  transferBytes: number;
  truncated: boolean;
  ttfbMs: number;
  /** Bot protection or a refusal answered instead of the page (lib/seo-audit/challenge.ts). */
  blocked?: Blocked | null;
  /** When the HTTPS certificate presented for the page expires (ISO), when it was read. */
  certificateExpires?: string | null;
}

/**
 * What a tested link's answer means. Only a missing page (404, 410) or a domain that doesn't exist is a
 * confirmed broken link; refusals, sign-in walls, rate limits and server errors may be aimed at
 * automated checks like ours, so they are reported as unverified, never as broken.
 */
export type LinkOutcome = "ok" | "broken" | "restricted" | "auth" | "rate-limited" | "unavailable" | "unknown";

export function classifyLink(status: number | null, failure?: string | null, blocked?: boolean): LinkOutcome {
  if (status === null) return failure === "dns" ? "broken" : failure === "refused" || failure === "disallowed" ? "restricted" : "unknown";
  if (blocked) return "restricted";
  if (status < 400) return "ok";
  if (status === 404 || status === 410) return "broken";
  if (status === 401 || status === 407) return "auth";
  if (status === 429) return "rate-limited";
  if (status === 408 || (status >= 500 && status < 600)) return "unavailable";
  // 403, 451, LinkedIn's 999 and other refusals, plus 400s that servers send to unfamiliar clients.
  return "restricted";
}

export interface SiteSignals {
  /** blocked: bot protection answered instead of robots.txt. */
  robots: { url: string; status: number | null; text: string | null; blocked?: boolean };
  /** unreachable: the sitemap answered with a refusal, a challenge or a rate limit (or, with no status, has a "?" and was not asked), so we can't say whether it exists. */
  sitemap: { url: string; status: number | null; kind: "urlset" | "index" | "invalid" | "unreachable"; urlCount: number; listsPage: boolean | null; source: "robots" | "default" } | null;
  /** What http:// on the same host does. */
  http: { status: number | null; location: string | null } | null;
  /** The www./bare twin of the host. */
  twin: { host: string; status: number | null; finalUrl: string | null } | null;
  /** Results for a sample of the page's links. */
  linkChecks: { url: string; status: number | null; internal: boolean; outcome?: LinkOutcome; redirected?: boolean; finalUrl?: string | null }[];
  /** A few internal pages read in full, to compare titles and descriptions across the site. */
  pages?: SampledPage[];
  /** What a made-up address on the same site answers (null when bot protection answered). */
  missingPage?: { url: string; status: number; finalUrl: string; title?: string | null; h1?: string | null } | null;
  /** The canonical URL, when it names another page. */
  canonicalTarget?: { url: string; status: number | null; outcome: LinkOutcome; redirected: boolean; noindex: boolean } | null;
  ogImage?: { url: string; status: number | null; outcome: LinkOutcome; contentType: string | null } | null;
  /** Results for a spread of the sitemap's URLs. */
  sitemapSample?: { url: string; status: number | null; outcome: LinkOutcome; redirected: boolean }[];
  /** Results for a sample of the page's images; bytes from Content-Length when sent. */
  images?: { url: string; status: number | null; outcome: LinkOutcome; contentType: string | null; bytes: number | null }[];
  /** Other addresses that may serve this page (index files, the trailing-slash twin) and what they answer. */
  variants?: { url: string; status: number | null; outcome: LinkOutcome; redirected: boolean; finalUrl: string | null; canonical: string | null }[];
}

/** An internal page read for comparison with the audited one. */
export interface SampledPage {
  url: string;
  title: string | null;
  description: string | null;
  h1: string | null;
  canonical: string | null;
  noindex: boolean;
}

/** Findings made from PageSpeed Insights, replaced when its results arrive. */
export const PSI_FINDING_IDS = new Set(["lighthouse", "cwv", "lighthouse-seo", "noindex-rendered"]);

/**
 * Lighthouse SEO audits that repeat a check of ours, by the findings that cover them: one fault must not
 * be reported, or counted, twice.
 */
const LIGHTHOUSE_COVERED: Record<string, string[]> = {
  "is-crawlable": ["noindex", "noindex-rendered", "unavailable-after", "robots"],
  "document-title": ["title"],
  "meta-description": ["description"],
  "http-status-code": ["status"],
  "link-text": ["anchor-generic", "anchor-empty"],
  "robots-txt": ["robots"],
  "image-alt": ["alt"],
  hreflang: ["hreflang"],
  canonical: ["canonical", "canonical-target"],
  viewport: ["viewport"],
};

/** Alt text that describes nothing: a word like "image", a number, or a file or camera name. */
const POOR_ALT = /^(image|img|photo|picture|pic|graphic|logo|icon|banner|untitled|placeholder|\d+|.*\.(jpe?g|png|gif|webp|avif|svg)|(img|dsc|dscn|dcim|screenshot|screen shot|pxl|whatsapp image)[\s_-]?[\w\s-]*\d.*)$/i;

/** Words too common to show that a title and a heading share a subject, or that a title is stuffed. */
const STOP_WORDS = new Set("a an and the of for to in on at by with from your our you we us is are be it its this that or as home page welcome".split(" "));
const significantWords = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
const pathOf = (u: string) => {
  try {
    return new URL(u).pathname;
  } catch {
    return u;
  }
};

type Push = (category: CategoryKey, id: string, severity: Severity, weight: number, title: string, detail: string, fix?: string, evidence?: string[], flag?: "critical" | "doubt") => void;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const take = <T,>(list: T[], n = 6) => list.slice(0, n);

/* Arial advance widths (per 1000 em) for printable ASCII, from space to tilde: Google sets desktop titles in 20px Arial. */
const ARIAL = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const WIDE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

/** Approximate width of a title in Google's desktop results (20px Arial), in pixels. */
export function titlePixels(text: string): number {
  let units = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    units += code >= 32 && code <= 126 ? ARIAL[code - 32] : ch === "\u2014" ? 1000 : ch === "\u2013" ? 556 : /[\u2018\u2019]/.test(ch) ? 222 : WIDE.test(ch) ? 1000 : 556;
  }
  return Math.round((units / 1000) * 20);
}
/** Google truncates desktop titles at about this width. */
const TITLE_MAX_PX = 600;

const HREFLANG = /^(x-default|[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?)$/i;

/** Every node with an @type in a JSON-LD value (arrays and @graph flattened). */
export function schemaNodes(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(schemaNodes);
  if (!value || typeof value !== "object") return [];
  const node = value as Record<string, unknown>;
  const own = "@type" in node ? [node] : [];
  return [...own, ...("@graph" in node ? schemaNodes(node["@graph"]) : [])];
}

/** An image's file name without folders, query or extension, lower-cased ("slidebg1" for /img/slidebg1.jpg?v=2). */
const fileStem = (src: string) => decodeURIComponent(src.split(/[?#]/)[0].split("/").pop() ?? "").replace(/\.[a-z0-9]{2,5}$/i, "").toLowerCase();

/** Schema.org types that describe a place customers can visit or a business serving an area. */
const LOCAL_TYPES = /^(LocalBusiness|.*Business|.*Store|.*Shop|Restaurant|Cafe.*|Hotel|.*Agency|.*Service|Dentist|Physician|.*Clinic|AutoDealer|AutoRepair|.*Contractor|Electrician|Plumber|Locksmith|.*Office|LegalService|Attorney|Notary|AccountingService|FinancialService|InsuranceAgency|RealEstateAgent|HealthAndBeautyBusiness|HomeAndConstructionBusiness|.*Center|.*Centre)$/;

/** UK cities and large towns: a title naming any of them already says where the business is. */
const UK_PLACES =
  /\b(aberdeen|bath|bedford|belfast|birmingham|blackburn|blackpool|bolton|bournemouth|bradford|brighton|bristol|cambridge|canterbury|cardiff|carlisle|chelmsford|cheltenham|chester|chesterfield|colchester|coventry|crawley|croydon|derby|doncaster|dundee|durham|edinburgh|exeter|glasgow|gloucester|guildford|halifax|harrogate|huddersfield|hull|inverness|ipswich|kent|lancaster|leeds|leicester|lincoln|liverpool|london|luton|maidstone|manchester|middlesbrough|milton keynes|newcastle|newport|northampton|norwich|nottingham|oldham|oxford|perth|peterborough|plymouth|portsmouth|preston|reading|rochdale|rotherham|salford|salisbury|sheffield|slough|solihull|southampton|southend|st albans|stockport|stoke|sunderland|surrey|sussex|swansea|swindon|telford|wakefield|walsall|warrington|watford|wigan|winchester|wolverhampton|worcester|york|yorkshire|lancashire|essex|devon|cornwall|cheshire|midlands|hampshire|berkshire|merseyside)\b/i;

const kb = (bytes: number) => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.round(bytes / 1000)} KB`);
const DAY = 24 * 60 * 60 * 1000;

const typesOf = (node: Record<string, unknown>) => (Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]]).filter((t): t is string => typeof t === "string");

/** Whether robots.txt was read: "none" when it answered 4xx (not 429), which Google treats as allowing everything. */
export function robotsState(site: SiteSignals): "read" | "none" | "unknown" {
  const { status, text, blocked } = site.robots;
  if (blocked || status === null || status === 429 || status >= 500) return "unknown";
  if (status >= 400) return "none";
  return text !== null ? "read" : "unknown";
}

export function auditFindings(fetched: FetchedPage, page: ParsedPage | null, site: SiteSignals): Finding[] {
  const findings: Finding[] = [];
  const push: Push = (category, id, severity, weight, title, detail, fix, evidence, flag) =>
    findings.push({ id, category, severity, weight, title, detail, ...(fix && severity !== "pass" ? { fix } : {}), ...(evidence?.length ? { evidence } : {}), ...(flag ? { [flag]: true } : {}) });

  const url = new URL(fetched.finalUrl);
  const contentType = (fetched.headers["content-type"] ?? "").toLowerCase();

  /* ---------- Indexing ---------- */

  const blocked = fetched.blocked ?? null;
  // 204 carries no content, so Google has nothing to process: not an answer with a page in it.
  const answered = fetched.status >= 200 && fetched.status < 300 && fetched.status !== 204;
  if (blocked) {
    const who = blocked.provider ? `${blocked.provider}'s bot protection` : "The server";
    push(
      "indexing",
      "blocked",
      "unverified",
      0,
      blocked.kind === "disallowed"
        ? "robots.txt asks our checker not to read this page, so we didn't"
        : blocked.kind === "unavailable"
        ? `The server said it was temporarily unavailable (HTTP 503), so we couldn't read the page`
        : blocked.kind === "rate-limited"
        ? `${who} rate-limited our request (HTTP ${blocked.status}), so we couldn't read the page`
        : blocked.kind === "challenge"
          ? `${who} answered with a bot challenge instead of the page`
          : `${who} refused our request (HTTP ${blocked.status})`,
      blocked.kind === "disallowed"
        ? "Our checker obeys robots.txt. Every check that needs the page's content was skipped and the score, if any, is partial. Whether Google is kept out too is a separate check, listed here."
        : blocked.kind === "unavailable"
        ? "It asked us to come back later (Retry-After), so there is no score rather than one worked out from an error page. Try again in a minute. If it keeps happening, search engines meet it too and crawl the site less."
        : "We only saw a challenge or refusal page, so every check that needs the page's content was skipped and the score, if any, is partial. This is not proof that search engines are blocked: protection services recognise verified crawlers such as Googlebot and Bingbot by their IP addresses and usually let them through. AI assistants' crawlers, link previews and SEO tools may not be treated the same way.",
      blocked.kind === "disallowed"
        ? `To audit the page in full, add these lines to robots.txt and run the audit again: “User-agent: ${BOT_TOKEN}”, then “Allow: /”.`
        : "Open Google Search Console's URL Inspection and run “Test live URL” to see the page as Googlebot gets it. In your protection service's settings, check which bots are allowed, including the AI crawlers you want to reach you.",
      blocked.evidence,
    );
  } else if (answered) {
    push("indexing", "status", "pass", 10, `The page answers ${fetched.status} OK`, "Search engines can fetch it and consider it for their index.");
  } else {
    push(
      "indexing",
      "status",
      "fail",
      10,
      `The page answers with HTTP ${fetched.status}`,
      fetched.status >= 500
        ? "Server errors stop the page being indexed, and repeated ones make Google crawl the whole site more slowly. We asked twice before reporting it."
        : fetched.status === 204
          ? "204 means “no content”, so Google has nothing to read or index."
          : "Pages that answer with an error code are dropped from search results.",
      "Make the URL answer 200 with its content, or redirect it (301) to the page that replaced it.",
      undefined,
      "critical",
    );
  }

  if (blocked?.kind === "disallowed") {
    // Never requested, so nothing is known about redirects.
  } else if (fetched.redirects.length === 0) {
    push("indexing", "redirects", "pass", 3, "No redirects before the page", "The address you entered is the address that answers.");
  } else if (fetched.redirects.length === 1) {
    push("indexing", "redirects", "pass", 3, "One redirect before the page", "A single redirect is normal, for example http to https or adding www.", undefined, fetched.redirects.map((h) => `${h.status} ${h.url}`));
  } else {
    push(
      "indexing",
      "redirects",
      "warn",
      3,
      `A chain of ${fetched.redirects.length} redirects before the page`,
      "Each hop adds a round trip for visitors and crawlers; Googlebot follows up to ten, but long chains waste crawl and slow the first visit.",
      "Point links and the first redirect straight at the final URL.",
      [...fetched.redirects.map((h) => `${h.status} ${h.url}`), `${fetched.status} ${fetched.finalUrl}`],
    );
  }
  const temporary = fetched.redirects.filter((h) => h.status === 302 || h.status === 307);
  if (temporary.length > 0) {
    push("indexing", "redirect-type", "warn", 2, "Temporary redirects (302/307) on the way", "A temporary redirect tells search engines the old address will return, so the move is not consolidated as quickly as with a permanent one.", "Use 301 or 308 for permanent moves.", temporary.map((h) => `${h.status} ${h.url}`));
  }

  // An error status is already the finding; its body being something else isn't a second one.
  if (!page && answered && !blocked) {
    push(
      "indexing",
      "content-type",
      "unverified",
      0,
      "This address isn't a web page, so there is no score",
      `It returned ${contentType || "no content type"}, so there are no titles, headings or links to read. Google can index some other files, such as PDFs, but this audit only judges HTML pages.`,
      "Audit a web page instead, such as your homepage. If this address should be one, make the server send it as text/html.",
      undefined,
      "doubt",
    );
  }

  // A challenge page's own headers (often noindex) describe the challenge, not the page.
  const robotsHeaders = fetched.robotsHeaders ?? (fetched.headers["x-robots-tag"] ? [fetched.headers["x-robots-tag"]] : []);
  const robotsMeta = page?.robotsMeta ?? [];
  const robotsEvidence = (only: (v: string) => boolean = () => true) => [...robotsMeta.filter(only).map((v) => `<meta name="robots" content="${v}">`), ...robotsHeaders.filter(only).map((v) => `X-Robots-Tag: ${v}`)];
  const google = blocked ? googleDirectives([]) : googleDirectives(robotsMeta, robotsHeaders);
  const directives = google.rules;
  if (blocked) {
    // Nothing to say about indexing directives we couldn't read.
  } else if (directives.has("noindex")) {
    push(
      "indexing",
      "noindex",
      "fail",
      10,
      "The page tells Google not to index it (noindex)",
      "With noindex in a robots meta tag or the X-Robots-Tag header, the page will not appear in search results at all.",
      "Remove noindex if this page should be found in search. Keep it only on pages you deliberately hide.",
      robotsEvidence(),
      "critical",
    );
  } else {
    push("indexing", "noindex", "pass", 10, "No noindex in the page as served", "Neither the robots meta tag in the HTML nor the X-Robots-Tag header tells Google to leave the page out. Google's speed test checks again once scripts have run.");
  }
  // One finding however many dates are given: the most restrictive reading is the one that counts.
  const expiries = google.unavailableAfter.map((date) => ({ date, state: expiry(date) }));
  const expired = expiries.find((e) => e.state === "expired") ?? expiries.find((e) => e.state === "unclear") ?? expiries.find((e) => e.state === "invalid") ?? expiries[0];
  if (expired) {
    const evidence = robotsEvidence((v) => /unavailable_after/i.test(v));
    if (expired.state === "expired") {
      push("indexing", "unavailable-after", "fail", 10, `The page told Google to drop it after ${expired.date}`, "unavailable_after is a date after which Google stops showing the page in results, and this one has passed.", "Remove unavailable_after, or give a date still to come, if the page should be found in search.", evidence, "critical");
    } else if (expired.state === "unclear") {
      push("indexing", "unavailable-after", "warn", 2, `The page asks Google to drop it around now (${expired.date})`, "unavailable_after is a date after which Google stops showing the page in results. Without an exact time and time zone we can't tell whether this one has passed.", "Remove it, or give a later date, if the page should stay in search.", evidence, "doubt");
    } else if (expired.state === "invalid") {
      push("indexing", "unavailable-after", "warn", 2, "We can't read the date in unavailable_after", "Google ignores the directive when its date isn't valid, so the page would stay in results. If Google does understand this date, the page drops out when it passes.", "Use a date such as 2027-01-31, or remove the directive.", evidence, "doubt");
    } else {
      push("indexing", "unavailable-after", "info", 0, `The page leaves Google's results after ${expired.date}`, "unavailable_after tells Google to stop showing the page after that date. It has no effect before then.", "Remove it if the page should stay in search.", evidence);
    }
  }
  if (directives.has("nofollow")) {
    push("indexing", "nofollow", "warn", 4, "The page asks search engines not to follow its links (nofollow)", "Links on this page pass no signals to the pages they point to, including your own.", "Remove nofollow from the robots directives unless it is deliberate.");
  }

  let robots: Robots | null = null;
  if (site.robots.blocked || site.robots.status === 429) {
    push("indexing", "robots", "unverified", 0, "robots.txt answered our request with bot protection or a rate limit", "We couldn't read the rules crawlers get, so crawler permissions are unknown. Verified search crawlers are usually let through.", "Check robots.txt in Google Search Console's robots.txt report.", [site.robots.url], "doubt");
  } else if (site.robots.status === null) {
    push("indexing", "robots", "unverified", 0, "robots.txt didn't answer in time", "We couldn't reach robots.txt, so we can't say whether crawlers are allowed in. If it is slow or failing for Google too, Google crawls less until it answers.", "Check that /robots.txt answers quickly with 200 (or 404 when you have none).", [site.robots.url], "doubt");
  } else if (site.robots.status >= 500) {
    push(
      "indexing",
      "robots",
      "fail",
      8,
      `robots.txt answers with a server error (${site.robots.status})`,
      "While robots.txt fails with 5xx, Google first stops crawling the whole site, then goes by the last copy it read, if it has one. A short fault does little harm; a lasting one stops new and changed pages being picked up. We saw one answer, so we can't say how long it has lasted.",
      "Make /robots.txt answer 200, or 404 if you don't need one, then check Search Console's robots.txt report.",
      [site.robots.url],
      "doubt",
    );
  } else if (site.robots.status >= 400) {
    push(
      "indexing",
      "robots",
      "info",
      0,
      site.robots.status === 404 || site.robots.status === 410 ? "No robots.txt" : `robots.txt answers ${site.robots.status}`,
      "Google treats a robots.txt that answers with a 4xx error (other than 429) as if there were none: every crawler may fetch everything. That is fine, but a robots.txt is also where you point crawlers at your sitemap.",
      "Add a /robots.txt with a Sitemap: line.",
      [site.robots.url],
    );
  } else if (site.robots.text !== null) {
    robots = parseRobots(site.robots.text);
    const pathWithQuery = url.pathname + url.search;
    const googlebot = isAllowed(robots, "googlebot", pathWithQuery);
    if (!googlebot.allowed) {
      push(
        "indexing",
        "robots",
        "fail",
        10,
        "robots.txt blocks Googlebot from this page",
        "Google cannot crawl the page, so it cannot read its content; it may still list the bare URL, with no description.",
        "Remove or narrow the rule that matches this path.",
        [googlebot.rule ?? "", site.robots.url].filter(Boolean),
        "critical",
      );
    } else {
      push("indexing", "robots", "pass", 8, "robots.txt lets Googlebot crawl this page", googlebot.rule ? `The deciding rule is “${googlebot.rule}”.` : "No rule in robots.txt matches this page.", undefined, [site.robots.url]);
    }
    const bing = isAllowed(robots, "bingbot", pathWithQuery);
    if (googlebot.allowed && !bing.allowed) {
      push("indexing", "robots-bing", "warn", 3, "robots.txt blocks Bing from this page", "Bingbot can't crawl the page, so Bing can't show it fully in its results.", "Check the rules in the Bingbot group.", [bing.rule ?? ""]);
    }
    // Platform paths blocked by default that don't change what the page shows: Cloudflare's scripts, shop checkouts.
    const notForRendering = /^\/(cdn-cgi|checkouts?|cart|wp-admin)\//i;
    const ownResources = (page?.renderResources ?? []).filter((r) => new URL(r).host === url.host && !notForRendering.test(new URL(r).pathname));
    if (googlebot.allowed && ownResources.length > 0) {
      const rules = robots;
      const blockedResources = ownResources.filter((r) => {
        const resource = new URL(r);
        return !isAllowed(rules, "googlebot", resource.pathname + resource.search).allowed;
      });
      if (blockedResources.length > 0) {
        push(
          "indexing",
          "robots-resources",
          "fail",
          6,
          `robots.txt blocks ${plural(blockedResources.length, "script or stylesheet", "scripts and stylesheets")} the page needs`,
          "Google renders pages like a browser. When robots.txt stops it fetching their CSS and JavaScript, it may see a broken or empty page and judge it not mobile-friendly.",
          "Let Googlebot fetch every script and stylesheet the page loads: remove or narrow the Disallow rules that match them.",
          take(blockedResources),
        );
      } else {
        push("indexing", "robots-resources", "pass", 6, "Google may fetch the page's scripts and stylesheets", "It can render the page as visitors see it.");
      }
    }
  } else {
    push("indexing", "robots", "unverified", 0, `robots.txt answered ${site.robots.status} without any rules we could read`, "We can't say whether crawlers are allowed in.", "Make /robots.txt answer 200 with its rules, or 404 when you have none.", [site.robots.url], "doubt");
  }

  if (site.sitemap && site.sitemap.kind !== "invalid" && site.sitemap.status !== null && site.sitemap.status < 300) {
    const what = site.sitemap.kind === "index" ? `a sitemap index of ${plural(site.sitemap.urlCount, "sitemap")}` : `${plural(site.sitemap.urlCount, "URL")}`;
    push("indexing", "sitemap", "pass", 2, `XML sitemap found (${what})`, site.sitemap.source === "robots" ? "It is declared in robots.txt, where every crawler can find it." : "Found at the default location.", undefined, [site.sitemap.url]);
    if (site.sitemap.source === "default") {
      push("indexing", "sitemap-robots", "warn", 2, "The sitemap is not declared in robots.txt", "Search engines you have not submitted it to find it fastest from a Sitemap: line in robots.txt.", `Add “Sitemap: ${site.sitemap.url}” to robots.txt.`);
    }
    if (site.sitemap.listsPage === false) {
      push("indexing", "sitemap-page", "info", 0, "This page is not in the sitemap", "That is fine for pages you don't want found; for important pages, listing them helps search engines notice changes.", "List every indexable page you care about in the sitemap.");
    }
    if (site.sitemap.listsPage === true && !blocked && (directives.has("noindex") || site.canonicalTarget)) {
      push(
        "indexing",
        "sitemap-conflict",
        "warn",
        3,
        directives.has("noindex") ? "The sitemap lists this page, but the page says noindex" : "The sitemap lists this page, but its canonical names another URL",
        "A sitemap should list only the canonical, indexable version of each page. Mixed signals make the sitemap less trustworthy, and Search Console reports them.",
        "List only canonical, indexable URLs in the sitemap.",
      );
    }
    const sampled = site.sitemapSample ?? [];
    const missing = sampled.filter((u) => u.outcome === "broken");
    const moved = sampled.filter((u) => u.outcome === "ok" && u.redirected);
    if (missing.length > 0 || moved.length > 0) {
      push(
        "indexing",
        "sitemap-health",
        missing.length > 0 ? "fail" : "warn",
        3,
        missing.length > 0
          ? `${plural(missing.length, "sitemap URL")} of the ${sampled.length} we tested ${missing.length === 1 ? "is" : "are"} missing (404 or 410)`
          : `${plural(moved.length, "sitemap URL")} of the ${sampled.length} we tested ${moved.length === 1 ? "redirects" : "redirect"}`,
        "A sitemap should list only final addresses that answer 200. Missing and redirected URLs waste crawl, and Search Console reports them as errors.",
        "Generate the sitemap from the live pages: drop removed pages and list moved ones by their new address.",
        take([...missing.map((u) => `${u.status ?? "No such domain"} ${u.url}`), ...moved.map((u) => `redirects: ${u.url}`)], 8),
      );
    } else if (sampled.some((u) => u.outcome === "ok")) {
      const checkedCount = sampled.filter((u) => u.outcome === "ok").length;
      push("indexing", "sitemap-health", "pass", 3, `The ${plural(checkedCount, "sitemap URL")} we could check answer without redirects`, "None is missing or moved.");
    }
  } else if (site.sitemap && site.sitemap.kind === "unreachable") {
    push("indexing", "sitemap", "unverified", 0, site.sitemap.status === null ? "The sitemap's address has a “?” in it" : `The sitemap refused our request (HTTP ${site.sitemap.status})`, site.sitemap.status === null ? "Our checker never opens such addresses, so we can't say whether it exists or is valid. Search engines can." : "Bot protection or a rate limit answered instead, so we can't say whether it exists or is valid.", "Check its status in Google Search Console's Sitemaps report.", [site.sitemap.url]);
  } else if (site.sitemap && site.sitemap.kind === "invalid") {
    push("indexing", "sitemap", "fail", 2, "The sitemap is not valid XML", "Search engines ignore a sitemap they cannot parse.", "Generate the sitemap with your CMS or framework and check it against the sitemap protocol.", [site.sitemap.url]);
  } else {
    push("indexing", "sitemap", "warn", 2, "No XML sitemap found", "Without one, search engines find pages only by following links, which is slower for new and deep pages. Google says a small site whose pages all link to each other may not need one.", "Publish /sitemap.xml and declare it in robots.txt.");
  }

  if (page) {
    const canonicals = page.canonicals.filter(Boolean);
    const headerCanonical = /<([^>]+)>\s*;\s*rel="?canonical"?/i.exec(fetched.headers.link ?? "")?.[1];
    if (headerCanonical) canonicals.push(headerCanonical);
    const tracking = trackingParams(url);
    const clean = withoutTracking(url);
    if (canonicals.length === 0) {
      push("indexing", "canonical", "warn", 4, "No canonical URL", "Without one, Google chooses which address is the original when the same page is reachable at several (tracking parameters, www, trailing slashes). Declaring it removes the guesswork.", `Add <link rel="canonical" href="${clean.href}"> to the head.`);
    } else {
      const resolved = [...new Set(canonicals.map((c) => { try { const u = new URL(c, url); u.hash = ""; return u.href; } catch { return c; } }))];
      if (resolved.length > 1) {
        push("indexing", "canonical", "fail", 4, "Conflicting canonical URLs", "When a page names more than one canonical, search engines ignore them all.", "Keep exactly one canonical.", resolved);
      } else if (resolved[0] === url.href) {
        push("indexing", "canonical", "pass", 4, "The canonical URL points to this page", "Search engines are told this address is the original.", undefined, resolved);
      } else if (tracking.length > 0 && resolved[0] === clean.href) {
        push("indexing", "canonical", "pass", 4, "The canonical URL points to this page without its tracking parameters", `The address you entered carries ${tracking.join(", ")}, which only records where a click came from. Pointing the canonical at the clean address is right: search engines index one version.`, undefined, resolved);
      } else {
        const target = new URL(resolved[0]);
        const same = target.hostname.replace(/^www\./, "") === url.hostname.replace(/^www\./, "") && target.pathname.replace(/\/$/, "") === url.pathname.replace(/\/$/, "") && withoutTracking(target).search === clean.search;
        push(
          "indexing",
          "canonical",
          "warn",
          4,
          same ? "The canonical URL differs slightly from this address" : "The canonical URL points to a different page",
          same
            ? "Protocol, www or a trailing slash differ. Search engines get mixed signals about which version to index."
            : "This page asks to be treated as a copy of another page. Google takes that as a strong hint and usually shows the other page instead, but it makes its own choice, so we can't say which one it has indexed. That is right for duplicates and wrong for original pages.",
          same ? "Make the canonical match the exact final URL of the page." : "If this page is original, point the canonical to its own address. URL Inspection in Search Console shows which one Google chose.",
          [resolved[0]],
          // Google ignores a canonical naming a page it can't index, so that one leaves this page where it was.
          same || site.canonicalTarget?.outcome === "broken" || site.canonicalTarget?.noindex ? undefined : "doubt",
        );
      }
      if (url.protocol === "https:" && resolved.some((c) => c.startsWith("http://"))) {
        push("indexing", "canonical-https", "warn", 3, "The canonical URL uses http://", "An insecure canonical on a secure page sends search engines to the http version.", "Use the https address in the canonical.");
      }
    }

    if (page.hreflang.length > 0) {
      const invalid = page.hreflang.filter((h) => !HREFLANG.test(h.lang));
      const self = page.hreflang.some((h) => { try { return [url.href, clean.href].includes(new URL(h.href, url).href); } catch { return false; } });
      const problems = [
        ...invalid.map((h) => `Invalid code “${h.lang}”`),
        ...(self ? [] : ["No entry for this page itself"]),
        ...(page.hreflang.some((h) => h.lang.toLowerCase() === "x-default") ? [] : ["No x-default"]),
      ];
      if (problems.length > 0) {
        push("indexing", "hreflang", invalid.length > 0 || !self ? "warn" : "info", 3, "hreflang annotations have gaps", "Google ignores hreflang sets that are invalid or not self-referencing, and shows visitors the wrong language version.", "Use ISO 639-1 language codes (with optional ISO 3166-1 region), include this page, add x-default, and make every alternate link back.", problems);
      } else {
        push("indexing", "hreflang", "pass", 3, `hreflang set for ${plural(page.hreflang.length, "language version")}`, "Including this page and an x-default.");
      }
    }
  }

  if (page && !blocked && answered) {
    const errorish = /\b(404|page not found|not found|no longer (?:exists|available)|doesn['’]t exist|does not exist)\b/i;
    const mainHeadings = page.headings.filter((h) => h.level === 1).map((h) => h.text);
    const said = [page.titles[0] ?? "", ...mainHeadings].filter((t) => errorish.test(t));
    // Words alone prove nothing: an article about 404s says them too. Proof is the site giving the same
    // title and “not found” heading to an address we made up, while its other pages say something else
    // (a site whose every page is served with one shell before scripts run would match itself).
    const signature = (title?: string | null, h1?: string | null) => `${title ?? ""}\n${h1 ?? ""}`.toLowerCase();
    const own = signature(page.titles[0], mainHeadings[0]);
    const made = site.missingPage;
    const others = (site.pages ?? []).filter((p) => p.url !== url.href);
    const proven = errorish.test(mainHeadings[0] ?? "") && made != null && made.status >= 200 && made.status < 300 && signature(made.title, made.h1) === own && others.length > 0 && others.every((p) => signature(p.title, p.h1) !== own);
    if (said.length > 0 && page.wordCount < 400 && proven) {
      push(
        "indexing",
        "soft-404",
        "fail",
        10,
        "This is the site's “not found” page, answering 200 OK (a soft 404)",
        "It has the same title and “not found” heading as an address we made up, while the site's other pages don't. Google treats such pages as soft 404s and keeps them out of results.",
        "Make missing pages answer 404 (or 410), or redirect them to their replacement.",
        [...said, `Same page at ${made.url}`],
        "critical",
      );
    } else if (said.length > 0 && page.wordCount < 400) {
      push(
        "indexing",
        "soft-404",
        "warn",
        0,
        "This looks like an error page that answers 200 OK (a soft 404)",
        "The title or main heading says the page wasn't found, yet the server says all is well. Google reports such pages as soft 404s and keeps them out of results. We can't confirm it from the wording alone; if the page is real, ignore this.",
        "Make missing pages answer 404 (or 410), or redirect them to their replacement.",
        said,
        "doubt",
      );
    }
  }

  if (site.missingPage && !blocked) {
    const { status, finalUrl } = site.missingPage;
    if (status >= 200 && status < 300) {
      const home = pathOf(finalUrl) === "/" && pathOf(site.missingPage.url) !== "/";
      push(
        "indexing",
        "missing-pages",
        "warn",
        5,
        home ? "Addresses that don't exist redirect to the homepage" : "Addresses that don't exist answer 200 OK",
        "We asked for a made-up address on the site and got a normal page back. Google treats these as soft 404s: it may index empty or duplicate pages and spend crawl on them instead of your real ones.",
        "Make unknown addresses answer 404 (a helpful 404 page is fine; the status code is what matters).",
        [`${status} ${site.missingPage.url}${finalUrl !== site.missingPage.url ? ` → ${finalUrl}` : ""}`],
      );
    } else if (status === 404 || status === 410) {
      push("indexing", "missing-pages", "pass", 5, `Addresses that don't exist answer ${status}`, "Search engines can tell a removed or mistyped address from a real page.");
    }
  }

  if (page && !blocked && (site.variants ?? []).length > 0) {
    const sameAsThis = (u: string | null) => {
      if (!u) return false;
      try {
        return new URL(u, url).href === url.href;
      } catch {
        return false;
      }
    };
    const answered = (site.variants ?? []).filter((v) => v.outcome === "ok");
    const duplicates = answered.filter((v) => !v.redirected && !sameAsThis(v.canonical));
    const handled = answered.filter((v) => v.redirected || sameAsThis(v.canonical));
    if (duplicates.length > 0) {
      push(
        "indexing",
        "url-variants",
        "warn",
        4,
        `The same page answers at ${plural(duplicates.length, "other address", "other addresses")}`,
        "Each copy can be crawled and indexed separately, splitting links and signals between them, and Google may show the wrong one. Common causes: links to /index.html, or a trailing slash that doesn't redirect.",
        "Redirect the other addresses here with a 301, link only to this one, and add a canonical tag that names it.",
        take(duplicates.map((v) => `${v.status} ${v.url}`)),
      );
    } else if (handled.length > 0) {
      push("indexing", "url-variants", "pass", 4, "Other forms of the address point here", "They redirect to this page or name it as canonical, so signals aren't split.", undefined, take(handled.map((v) => v.url)));
    }
  }

  if (site.canonicalTarget && !blocked) {
    const target = site.canonicalTarget;
    if (target.outcome === "broken" || (target.outcome === "ok" && target.noindex)) {
      push(
        "indexing",
        "canonical-target",
        "fail",
        4,
        target.outcome === "broken" ? `The canonical URL is missing (${target.status ?? "no such domain"})` : "The canonical URL is marked noindex",
        "Google ignores a canonical that points at a page it can't index, and has to guess which version to show.",
        "Point the canonical at the final, indexable URL that answers 200.",
        [target.url],
      );
    } else if (target.outcome === "ok" && target.redirected) {
      push("indexing", "canonical-target", "warn", 4, "The canonical URL redirects", "A canonical should name the final address. One that redirects is a weaker, mixed signal.", "Point the canonical at the address the redirect ends on.", [target.url]);
    } else if (target.outcome !== "ok") {
      push("indexing", "canonical-target", "unverified", 0, "We couldn't check the canonical URL", "It refused our request, needs a sign-in, didn't answer in time, or has a “?” in its address, which our checker never opens.", "Open it in a browser to check it answers 200.", [`${target.status ?? "—"} ${target.url}`]);
    }
  }

  /* ---------- Search engines and AI assistants (reported, never scored) ---------- */

  if (page && !blocked) {
    const limit = [...directives].map((d) => /^max-snippet\s*:\s*(-?\d+)$/.exec(d)?.[1]).find((v) => v !== undefined);
    const maxSnippet = limit === undefined ? null : Number(limit);
    const snippetEvidence = robotsEvidence((v) => /snippet/i.test(v));
    if (directives.has("nosnippet") || maxSnippet === 0) {
      push(
        "access",
        "nosnippet",
        "warn",
        0,
        "The page asks for no snippet (nosnippet)",
        "Google shows no text snippet for it and doesn't use its content as direct input for AI Overviews or AI Mode. Apple doesn't use it as context for answers in Siri and Safari. Other AI assistants set their own rules.",
        "Remove nosnippet unless you mean to keep the page's text out of results. To hide only part of a page, wrap that part in data-nosnippet.",
        snippetEvidence,
      );
    } else if (maxSnippet !== null && maxSnippet > 0) {
      push(
        "access",
        "max-snippet",
        maxSnippet < 50 ? "warn" : "info",
        0,
        `Snippets are limited to ${plural(maxSnippet, "character")} (max-snippet)`,
        "Google quotes at most this much of the page's text in results, and the same limit applies to what AI Overviews and AI Mode may use directly. Other AI assistants set their own rules.",
        "A limit this short keeps most of the text out of results. Raise it, or use max-snippet:-1 for no limit, unless the limit is deliberate.",
        snippetEvidence,
      );
    } else {
      push("access", "snippets", "pass", 0, "No snippet limits", "Search engines may quote the page's text in results, and Google may use it in AI Overviews and AI Mode.");
    }
    const honoured = new Set(["span", "div", "section"]);
    const valid = page.dataNosnippet.filter((tag) => honoured.has(tag));
    const ignored = page.dataNosnippet.filter((tag) => !honoured.has(tag));
    if (ignored.length > 0) {
      push("access", "data-nosnippet-invalid", "warn", 0, `data-nosnippet on ${plural(ignored.length, "element")} Google ignores it on`, "Google honours data-nosnippet only on span, div and section elements, so this text can still appear in snippets.", "Move the attribute to a span, div or section that wraps the text.", take([...new Set(ignored)].map((t) => `<${t} data-nosnippet>`)));
    }
    if (valid.length > 0) {
      push("access", "data-nosnippet", "info", 0, `${plural(valid.length, "part")} of the page kept out of snippets (data-nosnippet)`, "Google won't quote text inside these elements in results or use it as direct input for AI Overviews and AI Mode. Other AI assistants may still read it.");
    }
  }

  const state = robotsState(site);
  const access = crawlerAccess(robots, state, url.pathname + url.search).filter((c) => c.token !== "Googlebot" && c.token !== "Bingbot");
  const named = (list: CrawlerAccess[]) => list.map((c) => `${c.token} (${c.provider}): ${c.purpose}${c.rule ? `, ${c.rule}` : ""}`);
  if (state === "unknown") {
    push("access", "ai-crawlers", "unverified", 0, "AI assistants' crawler permissions are unknown", "We couldn't read robots.txt, so we can't say which AI crawlers it allows.");
  } else if (state === "none") {
    push("access", "ai-crawlers", "pass", 0, "No robots.txt, so every crawler is allowed", "Permission isn't proof of access: a firewall or bot protection can still turn crawlers away, and only the crawler itself can see that.");
  } else {
    const search = access.filter((c) => c.role === "search" && c.robots === "blocked");
    if (search.length > 0) {
      push(
        "access",
        "ai-crawlers",
        "warn",
        0,
        `robots.txt blocks ${plural(search.length, "AI search crawler")} from this page`,
        "These crawlers find the pages their assistants show and cite. OpenAI, for example, says sites that block OAI-SearchBot aren't shown in ChatGPT search answers. If that's deliberate, nothing needs to change.",
        "Remove the rule, or add an Allow group for the crawlers you want to reach you.",
        named(search),
      );
    } else {
      push("access", "ai-crawlers", "pass", 0, "robots.txt lets AI assistants' search crawlers in", "ChatGPT, Claude, Perplexity and Apple's search crawlers may fetch this page. Permission isn't proof of access: a firewall or bot protection can still turn them away, and only the crawler itself can see that.");
    }
    const user = access.filter((c) => c.role === "user" && c.robots === "blocked");
    if (user.length > 0) {
      push("access", "ai-user-fetchers", "info", 0, `robots.txt blocks ${plural(user.length, "fetcher")} AI assistants use when someone asks about a page`, "These fetch a page only when a person asks an assistant about it. OpenAI and Perplexity say theirs may not follow robots.txt, because a person asked.", undefined, named(user));
    }
    const training = access.filter((c) => c.role === "training" && c.robots === "blocked");
    if (training.length > 0) {
      push("access", "ai-training", "info", 0, `robots.txt opts out of AI training for ${plural(training.length, "crawler")}`, "That's a legitimate choice. It doesn't remove the site from search or AI search results: each provider controls training and search with separate crawlers.", undefined, named(training));
    }
  }

  /* ---------- Content ---------- */

  if (page) {
    // Presence is scored; length is a note: Google sets no title or description length, it only truncates.
    const [title] = page.titles;
    const placeholder = /^(home|homepage|home page|untitled|untitled document|index|welcome|new page|document|page|website|my site|my website|my blog|default|react app|vite \+ \w+( \+ ts)?|create next app|next\.js app|nuxt app|angular app|svelte app|coming soon|under construction)$/i;
    if (!title) {
      push("content", "title", "fail", 10, "The page has no title", "The title is the headline of your search result and one of the strongest signals of what the page is about.", "Add a unique <title> that leads with what the page offers, then your brand.");
    } else if (placeholder.test(title.trim()) || placeholder.test(title.split(/\s+[|\-–—:·•]\s+/)[0].trim())) {
      push("content", "title", "warn", 10, `The title is a placeholder (“${title}”)`, "A generic title says nothing about the page, so Google often rewrites it and searchers can't tell your result apart.", "Name the page's subject first, then your brand.", [title]);
    } else {
      push("content", "title", "pass", 10, "The page has a title", "It can serve as the headline of the page's search result.", undefined, [title]);
    }
    if (title) {
      const px = titlePixels(title);
      if (px > TITLE_MAX_PX) {
        push("content", "title-length", "info", 0, `The title is likely cut off in results (${title.length} characters, about ${px} px)`, `Google sets no length limit, but it truncates desktop titles at about ${TITLE_MAX_PX} pixels, so the end may not show.`, "Put the important words first so a cut doesn't lose them.", [title]);
      } else if (title.length < 30) {
        push("content", "title-length", "info", 0, `The title is short (${title.length} characters)`, "That's fine if it names the page clearly. Short titles sometimes leave out words people search for.", "Consider adding what the page offers, then your brand.", [title]);
      } else {
        push("content", "title-length", "pass", 0, `The title shows in full (${title.length} characters, about ${px} px)`, `Google truncates desktop titles at about ${TITLE_MAX_PX} px.`);
      }
    }
    if (page.titles.length > 1) push("content", "title-multiple", "warn", 2, `The page has ${page.titles.length} title tags`, "Browsers and search engines use only one, and which one is not guaranteed.", "Keep a single <title> in the head.", page.titles);
    if (title) {
      const counts = new Map<string, number>();
      for (const word of significantWords(title)) counts.set(word, (counts.get(word) ?? 0) + 1);
      const stuffed = [...counts].filter(([, n]) => n >= 3).map(([w]) => w);
      if (stuffed.length > 0) {
        push("content", "title-stuffing", "warn", 2, "The title repeats the same word three or more times", "Google's spam policies name keyword stuffing, and it often rewrites titles that repeat terms.", "Use each term once and write the title for people.", [title]);
      }
    }
    if (page.placeholders.length > 0) {
      push("content", "placeholder-text", "fail", 6, "Template or placeholder text is still on the page", "Text like “Lorem ipsum” or a theme's default tagline tells visitors and search engines the page is unfinished, and is duplicated across thousands of sites.", "Replace it with real copy, or remove the section.", page.placeholders);
    }

    const [description] = page.descriptions;
    if (!description) {
      push("content", "description", "warn", 3, "No meta description", "Google writes the snippet from the page text when there is none, which may not say why someone should click. A description is a suggestion Google may still rewrite.", "Write a short, unique description that says what the visitor gets.");
    } else {
      push("content", "description", "pass", 3, "The page has a meta description", "Search engines may use it as the snippet under your title.", undefined, [description]);
      if (description.length > 160) {
        push("content", "description-length", "info", 0, `The meta description is long (${description.length} characters)`, "Google sets no length limit, but snippets are usually cut at about 160 characters on desktop and less on mobile.", "Keep the important part in the first 150 characters.", [description]);
      } else if (description.length < 70) {
        push("content", "description-length", "info", 0, `The meta description is short (${description.length} characters)`, "There may be room to say more about why someone should click.");
      }
    }
    if (page.descriptions.length > 1) push("content", "description-multiple", "warn", 1, `The page has ${page.descriptions.length} meta descriptions`, "Only one is used.", "Keep a single meta description.");
    if (title && description && title.toLowerCase() === description.toLowerCase()) {
      push("content", "description-duplicate", "info", 0, "The description repeats the title", "The snippet adds nothing to the headline above it.", "Write the description as the reason to click.");
    }

    const h1s = page.headings.filter((h) => h.level === 1);
    if (h1s.length === 0) {
      push("content", "h1", "warn", 4, "No H1 heading", "A main heading tells readers and search engines what the page is about. Google doesn't require one, but it is the clearest way to say it.", "Give the page one H1 that states its subject.");
    } else if (h1s.every((h) => !h.text)) {
      push("content", "h1", "warn", 4, "The H1 heading is empty", "An empty heading (often an image or logo with no text) says nothing about the page.", "Put the page's subject in the H1 as text.");
    } else if (h1s.length > 1) {
      push("content", "h1", "pass", 4, `${h1s.length} H1 headings`, "Google says several H1s are fine. One clear main heading still makes the page's subject easiest to read.", undefined, h1s.map((h) => h.text));
    } else {
      push("content", "h1", "pass", 4, "One H1 heading", "The page has a single, clear main heading.", undefined, [h1s[0].text]);
    }
    const h1Text = h1s.find((h) => h.text)?.text;
    if (title && h1Text) {
      const titleWords = new Set(significantWords(title));
      if (titleWords.size > 0 && !significantWords(h1Text).some((w) => titleWords.has(w))) {
        push("content", "title-h1", "info", 0, "The title and the main heading share no words", "When the search headline and the page's heading describe different things, Google is more likely to rewrite the title. Often the H1 is a slogan or a slider caption.", "Make the title and the H1 name the same subject (they needn't be identical).", [`Title: ${title}`, `H1: ${h1Text}`]);
      }
    }

    const skips: string[] = [];
    page.headings.reduce((previous, h) => {
      if (h.level > previous + 1 && previous > 0) skips.push(`H${previous} → H${h.level}: “${h.text.slice(0, 60)}”`);
      return h.level;
    }, 0);
    if (skips.length > 0) {
      push("content", "heading-order", "info", 0, "Heading levels are skipped", "Screen reader users navigate by the heading outline, and a jump from H2 to H4 suggests a missing section. Search engines don't need a perfect outline.", "Step down one level at a time; style headings with CSS, not by level.", take(skips));
    } else if (page.headings.length > 1) {
      push("content", "heading-order", "pass", 0, "Headings form a clean outline", `${plural(page.headings.length, "heading")}, no levels skipped.`);
    }

    // Google ranks no word count, so length is context; but a page with almost no text gives search
    // engines (and AI assistants, which mostly don't run JavaScript) nothing to understand it by.
    if (page.wordCount < 100) {
      push(
        "content",
        "words",
        "warn",
        6,
        `Very little text in the HTML (${plural(page.wordCount, "word")})`,
        "There is almost nothing for search engines to understand the page from, so it has little chance of ranking for what you offer. If the text appears only after JavaScript runs, see the rendering check under Technical.",
        "Say in plain text what you offer, who for and where: a few short paragraphs a visitor would find useful.",
      );
    } else if (page.wordCount < 300) {
      push("content", "words", "info", 0, `${plural(page.wordCount, "word")} of text`, "There is no word count Google ranks by. Short is fine when the page answers what its visitors came for.");
    } else {
      push("content", "words", "pass", 0, `${page.wordCount.toLocaleString("en-GB")} words of text`, "Plenty for search engines to understand the page from.");
    }

    const others = (site.pages ?? []).filter((p) => {
      // Pages meant to duplicate another (filters, pagination) name it as canonical; leave them out.
      // Another address for this same page is reported under url-variants, not as a second page.
      if (p.noindex || p.url === url.href || (site.variants ?? []).some((v) => v.url === p.url || v.finalUrl === p.url)) return false;
      if (!p.canonical) return true;
      try {
        return new URL(p.canonical, p.url).href.replace(/\/$/, "") === p.url.replace(/\/$/, "");
      } catch {
        return true;
      }
    });
    const compared = [{ url: url.href, title: title ?? null, description: description ?? null, h1: h1Text ?? null }, ...new Map(others.map((p) => [p.url, p])).values()];
    if (compared.length >= 3) {
      const duplicates = (key: "title" | "description") => {
        const groups = new Map<string, string[]>();
        for (const p of compared) {
          const value = p[key]?.trim().toLowerCase();
          if (value) groups.set(value, [...(groups.get(value) ?? []), p.url]);
        }
        return [...groups].filter(([, urls]) => urls.length > 1);
      };
      const titleDupes = duplicates("title");
      const sharing = titleDupes.reduce((n, [, urls]) => n + urls.length, 0);
      if (titleDupes.length > 0) {
        push(
          "content",
          "titles-unique",
          sharing / compared.length >= 0.5 ? "fail" : "warn",
          6,
          `${sharing} of the ${compared.length} pages we read share a title`,
          "Google asks for a unique title on every page. Pages with the same title compete for the same searches, and Google often rewrites duplicates. When most pages share one, the template is setting it.",
          "Give each page its own title that names its own subject.",
          take(titleDupes.map(([value, urls]) => `“${value}” on ${urls.length} pages: ${urls.slice(0, 3).map(pathOf).join(", ")}`)),
        );
      } else {
        push("content", "titles-unique", "pass", 6, `Each of the ${compared.length} pages we read has its own title`, "They don't compete with each other for the same searches.");
      }
      const descriptionDupes = duplicates("description");
      if (descriptionDupes.length > 0) {
        push(
          "content",
          "descriptions-unique",
          "warn",
          2,
          `${descriptionDupes.reduce((n, [, urls]) => n + urls.length, 0)} of the ${compared.length} pages we read share a meta description`,
          "A description copied across pages tells searchers nothing about each one, so Google usually writes its own snippet instead.",
          "Write a description for each important page, or leave it out where you can't.",
          take(descriptionDupes.map(([value, urls]) => `“${value.slice(0, 80)}${value.length > 80 ? "…" : ""}” on ${urls.length} pages`)),
        );
      }
      const gaps = compared.slice(1).flatMap((p) => [...(p.title ? [] : [`No title: ${pathOf(p.url)}`]), ...(p.description ? [] : [`No description: ${pathOf(p.url)}`]), ...(p.h1 ? [] : [`No H1: ${pathOf(p.url)}`])]);
      if (gaps.length > 0) {
        push("content", "sampled-basics", "warn", 4, `Other pages we read lack a title, description or H1 (${plural(gaps.length, "gap")})`, "Gaps on linked pages usually come from a template, so they likely repeat across the site.", "Fix the page template so every page gets a title, a description and an H1.", take(gaps, 8));
      } else {
        push("content", "sampled-basics", "pass", 4, `The ${plural(compared.length - 1, "other page")} we read have a title, a description and an H1`, "The site's templates cover the basics.");
      }
    }

    // Local relevance: a business showing its address should say where it works in the title or main heading.
    if (url.pathname === "/" && page.places.length > 0 && title) {
      const headline = `${title} ${h1Text ?? ""}`.toLowerCase();
      // The post town or any place word from the address (its first part for "Stoke-on-Trent"), or any well-known UK place.
      const named = (place: string) => headline.includes(place.toLowerCase()) || headline.includes(place.toLowerCase().split("-")[0]);
      // "Boiler repairs in Chorley": a title or heading that says "in/near/across <Place>" names a location.
      const saysWhere = /\b(in|near|across|around|serving|covering)\s+(the\s+)?[A-Z][a-z]{2,}/.test(`${title} ${h1Text ?? ""}`);
      if (!page.places.some(named) && !UK_PLACES.test(headline) && !saysWhere) {
        push(
          "content",
          "local-title",
          "warn",
          0,
          "The title and main heading don't say where you are",
          `The page shows an address in ${page.places[0]}, but neither the title nor the H1 mentions it. Local searches (“plumber in Chorlton”) are matched first on the title and headings; naming the town is usually the cheapest local SEO win. Skip this if you serve the whole country.`,
          `Add the town you serve to the title and H1, for example “${(title.split(/\s+[|\-–—:·•]\s+/)[0] || title).slice(0, 40)} in ${page.places[0]}”.`,
          [`Title: ${title}`, ...(h1Text ? [`H1: ${h1Text}`] : []), `Address: ${page.places[0]}`],
        );
      }
    }

    const thisYear = new Date().getUTCFullYear();
    if (page.copyrightYear !== null && page.copyrightYear <= thisYear - 3 && page.copyrightYear >= 1995) {
      push(
        "content",
        "copyright-year",
        "info",
        0,
        `The copyright notice says ${page.copyrightYear}`,
        "A year long past makes a site look unmaintained to visitors deciding whether to get in touch. It doesn't affect ranking by itself, but it often goes with content that hasn't been reviewed in as long.",
        "Update the year (or show the current one automatically), and review the pages for anything out of date.",
      );
    }

    if (!page.lang) {
      push("content", "lang", "warn", 3, "No language declared", "The lang attribute on <html> tells browsers, screen readers and search engines which language the page is in.", "Add lang to the html element, for example <html lang=\"en-GB\">.");
    } else if (!HREFLANG.test(page.lang)) {
      push("content", "lang", "warn", 3, `The language code “${page.lang}” is not valid`, "Browsers and assistive technology may not recognise it.", "Use a BCP 47 code such as en, en-GB or fr-CA.");
    } else {
      push("content", "lang", "pass", 3, `Language declared (${page.lang})`, "Browsers, screen readers and search engines know the page's language.");
    }
    if (page.metaKeywords) {
      push("content", "keywords", "info", 0, "The page has a meta keywords tag", "Google has ignored it for years; it mainly shows competitors which terms you target.", "You can remove it.");
    }
  }

  /* ---------- Technical ---------- */

  if (url.protocol === "https:") {
    push("technical", "https", "pass", 8, "Served over HTTPS", "Google uses HTTPS as a (light) ranking signal, and browsers flag pages without it as not secure.");
  } else {
    push("technical", "https", "fail", 8, "Not served over HTTPS", "Browsers mark the page “Not secure” and Google prefers HTTPS versions of pages.", "Install a TLS certificate and redirect every http:// address to https:// with a 301.");
  }
  if (site.http) {
    const toHttps = site.http.location && /^https:/i.test(new URL(site.http.location, `http://${url.host}`).href);
    if (site.http.status && site.http.status >= 300 && site.http.status < 400 && toHttps) {
      push("technical", "http-redirect", site.http.status === 301 || site.http.status === 308 ? "pass" : "warn", 4, site.http.status === 301 || site.http.status === 308 ? "http:// redirects to https:// permanently" : `http:// redirects to https:// with a temporary ${site.http.status}`, "Visitors and links that use the insecure address end up on the secure one.", "Use a 301 so search engines consolidate the two versions.");
    } else if (site.http.status && site.http.status < 300) {
      push("technical", "http-redirect", "fail", 4, "The http:// version is served without a redirect", "Two copies of the site (http and https) compete as duplicates, and visitors who type the bare domain stay on the insecure one.", "Redirect every http:// request to the same path on https:// with a 301.");
    }
  }
  if (site.twin && site.twin.status !== null) {
    const twinFinal = site.twin.finalUrl ? new URL(site.twin.finalUrl) : null;
    if (twinFinal && twinFinal.host === url.host) {
      push("technical", "www", "pass", 4, `${site.twin.host} redirects to ${url.host}`, "One version of the domain, so links and signals are not split.");
    } else if (site.twin.status >= 200 && site.twin.status < 300) {
      push("technical", "www", "warn", 4, `${site.twin.host} and ${url.host} both serve the site`, "With and without www are treated as different sites; serving both splits links and can create duplicates.", `Redirect ${site.twin.host} to ${url.host} with a 301 (or the other way round, consistently).`);
    }
  }
  if (url.protocol === "https:" && fetched.certificateExpires) {
    const days = Math.floor((new Date(fetched.certificateExpires).getTime() - Date.now()) / DAY);
    const date = new Date(fetched.certificateExpires).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    if (days < 7) {
      push("technical", "certificate", "fail", 5, days < 0 ? "The HTTPS certificate has expired" : `The HTTPS certificate expires in ${plural(days, "day")}`, "When it lapses, browsers show a full-page security warning instead of the site, and most visitors (and Google's crawler) go no further.", "Renew the certificate now, and check why automatic renewal didn't run.", [`Expires ${date}`]);
    } else if (days < 14) {
      push("technical", "certificate", "warn", 5, `The HTTPS certificate expires in ${days} days`, "Automatic renewal (Let's Encrypt and most hosts) normally happens about 30 days before expiry, so this close usually means renewal is failing.", "Check the certificate's renewal with your host before it lapses.", [`Expires ${date}`]);
    } else {
      push("technical", "certificate", "pass", 0, `The HTTPS certificate is valid until ${date}`, "Not due for renewal soon.");
    }
  }

  if (page && !blocked) {
    const tools = page.analytics;
    const modern = tools.filter((t) => t !== "Universal Analytics");
    if (tools.length === 0) {
      push("technical", "analytics", "warn", 0, "No analytics found on the page", "Without analytics you can't see how many people visit, where they come from or which pages bring enquiries, so there's no way to tell whether SEO work is paying off. (A tag loaded by a consent tool after the visitor agrees may not show here.)", "Add Google Analytics 4 or a privacy-friendly tool such as Plausible, and connect Google Search Console.");
    } else if (modern.length === 0) {
      push("technical", "analytics", "warn", 0, "Only Universal Analytics is installed", "Google switched Universal Analytics off in 2023 and 2024: this tag no longer records any visits.", "Replace it with Google Analytics 4 (or another tool) and remove the old tag.", tools);
    } else {
      push("technical", "analytics", "pass", 0, `Analytics found: ${modern.join(", ")}`, "Visits can be measured, so the effect of changes can be seen.");
    }
  }

  // Below here the response's own headers and timing are about the challenge when bot protection answered.
  const hsts = fetched.headers["strict-transport-security"];
  if (url.protocol === "https:" && !blocked) {
    // Security, not search: noted, never scored.
    if (hsts && /max-age=\d+/i.test(hsts)) push("technical", "hsts", "pass", 0, "HSTS is enabled", "Browsers go straight to https for this site.", undefined, [hsts]);
    else push("technical", "hsts", "info", 0, "No HSTS header", "Strict-Transport-Security makes browsers skip the insecure first request on return visits.", "Send Strict-Transport-Security: max-age=31536000 once every subdomain works over HTTPS.");
  }

  const cacheHit = [fetched.headers["x-vercel-cache"], fetched.headers["cf-cache-status"], fetched.headers["x-cache"], fetched.headers["x-nextjs-cache"]].some((v) => /\bHIT\b/i.test(v ?? ""));
  if (blocked) {
    // The challenge's timing says nothing about the page.
  } else if (fetched.ttfbMs >= 800 && cacheHit) {
    push("technical", "ttfb", "pass", 6, `Served from a CDN cache (first byte in ${(fetched.ttfbMs / 1000).toFixed(1)} s from our server)`, "The page came straight from a cache, so the wait we measured is the distance between our server and the nearest cache, not your server's work. Visitors near a cache location get it much faster.");
  } else if (fetched.ttfbMs < 800) {
    push("technical", "ttfb", "pass", 6, `The server started answering in ${fetched.ttfbMs} ms`, "Measured from the moment the connection was ready, so the distance to our server doesn't count. Under 0.8 s is what web.dev calls good.");
  } else if (fetched.ttfbMs < 1800) {
    push("technical", "ttfb", "warn", 6, `The server took ${(fetched.ttfbMs / 1000).toFixed(1)} s to start answering`, "A slow first byte delays everything else on the page and can make crawling slower. Measured once, from the moment the connection was ready, so a cold cache can count.", "Cache rendered pages or put them behind a CDN; check slow database queries or plugins.");
  } else {
    push("technical", "ttfb", "fail", 6, `The server took ${(fetched.ttfbMs / 1000).toFixed(1)} s to start answering`, "Very slow responses hurt Largest Contentful Paint and can reduce how much Google crawls.", "Cache rendered pages or put them behind a CDN; check slow database queries or plugins.");
  }

  const encoding = fetched.headers["content-encoding"];
  if (page && fetched.htmlBytes > 1400) {
    if (encoding && /gzip|br|zstd|deflate/i.test(encoding)) push("technical", "compression", "pass", 3, `HTML is compressed (${encoding})`, `${(fetched.transferBytes / 1024).toFixed(0)} KB over the wire for ${(fetched.htmlBytes / 1024).toFixed(0)} KB of HTML.`);
    else push("technical", "compression", "warn", 3, "HTML is sent uncompressed", "Compression usually cuts HTML to a quarter of its size, which speeds up every visit.", "Turn on Brotli or gzip on the server or CDN.");
  }
  if (fetched.htmlBytes > 1_000_000 && !blocked) {
    push("technical", "html-size", "warn", 3, `The HTML is large (${(fetched.htmlBytes / 1_000_000).toFixed(1)} MB)`, "Heavy HTML is slow to download and parse, especially on phones, and crawlers stop reading very large files.", "Move inline data, SVG and styles out of the HTML; paginate long lists.");
  }

  if (page) {
    if (!page.viewport) {
      push("technical", "viewport", "fail", 7, "No viewport meta tag", "Without it, phones render the page as a shrunken desktop page. Google indexes the mobile version of pages.", "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">.");
    } else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(page.viewport)) {
      push("technical", "viewport", "warn", 7, "The viewport stops visitors zooming", "Blocking zoom fails accessibility guidelines (WCAG 1.4.4).", "Remove user-scalable=no and maximum-scale from the viewport tag.", [page.viewport]);
    } else {
      push("technical", "viewport", "pass", 7, "Mobile viewport set", "The page is set up for phone screens.", undefined, [page.viewport]);
    }
    if (!page.hasDoctype) push("technical", "doctype", "warn", 2, "No <!DOCTYPE html>", "Browsers fall back to quirks mode, which changes layout in old, inconsistent ways.", "Start the document with <!DOCTYPE html>.");
    if (!page.charset && !/charset=/i.test(contentType)) push("technical", "charset", "warn", 2, "No character encoding declared", "Browsers may guess wrong and show garbled characters.", "Add <meta charset=\"utf-8\"> as the first element in the head.");
    if (!page.favicon) push("technical", "favicon", "warn", 1, "No favicon declared", "Google shows a site's favicon beside its results on mobile; without one you get a generic globe.", "Add <link rel=\"icon\" href=\"/favicon.ico\"> (at least 48×48).");
    else push("technical", "favicon", "pass", 1, "Favicon declared", "It can appear beside your search results.");
    let path = url.pathname;
    try {
      path = decodeURIComponent(url.pathname);
    } catch {
      // Malformed escapes: judge the path as it is.
    }
    const urlIssues = [
      ...(/[A-Z]/.test(path) ? ["Uppercase letters (URLs are case-sensitive, so /Page and /page are two addresses)"] : []),
      ...(/_/.test(path) ? ["Underscores (Google recommends hyphens to separate words in URLs)"] : []),
      ...(url.href.length > 115 ? [`${url.href.length} characters long`] : []),
    ];
    if (urlIssues.length > 0) push("technical", "url", "info", 0, "The URL could be easier to read", "Short, lowercase, hyphenated addresses are easier to share and show their subject in results. Not a ranking problem, and not worth changing an established URL for.", "Use short lowercase paths with hyphens for new pages.", urlIssues);
    if (page.metaRefresh) push("technical", "meta-refresh", "warn", 3, "The page uses a meta refresh", "Search engines treat a timed refresh as a weak redirect, and it disorients visitors and screen reader users.", "Use a server-side 301 redirect instead.", [page.metaRefresh]);
    if (page.insecureResources.length > 0) {
      push("technical", "mixed-content", "fail", 5, `${plural(page.insecureResources.length, "resource")} loaded over http://`, "Browsers block insecure scripts and styles on secure pages and warn about insecure images, which can break the page.", "Load every resource over https://.", take(page.insecureResources));
    }
    if (page.blockingScripts > 2) {
      push("technical", "blocking-scripts", "warn", 3, `${page.blockingScripts} render-blocking scripts in the head`, "The browser stops drawing the page until each one downloads and runs.", "Add defer (or async) to scripts that don't need to run before the page is drawn.");
    }
    if (page.wordCount < 80 && page.scripts >= 3) {
      push("technical", "rendering", "warn", 5, "The content appears to depend on JavaScript", "The HTML as served has almost no text. Google can render JavaScript, but later and not always fully, and many other crawlers and AI assistants don't run it at all.", "Render the main content on the server (SSR or static generation).");
    }
  }

  /* ---------- Links ---------- */

  if (page) {
    const web = page.links.filter((l) => l.url);
    const internal = [...new Set(web.filter((l) => l.internal).map((l) => l.url))];
    const external = [...new Set(web.filter((l) => !l.internal).map((l) => l.url))];
    if (internal.length === 0) {
      push("links", "internal", "warn", 6, "No internal links", "Crawlers discover your other pages by following links; a page that links nowhere is a dead end.", "Link to related pages with descriptive anchor text.");
    } else {
      push("links", "internal", "pass", 6, `${plural(internal.length, "internal link")}, ${plural(external.length, "external link")}`, "Crawlers can follow them to the rest of the site.");
    }
    // Anchor text tells search engines about the page linked to, so internal links count; "#…" toggles aren't destinations.
    const empty = page.links.filter((l) => l.url && l.internal && !l.text && !l.href.startsWith("#"));
    if (empty.length > 0) {
      push("links", "anchor-empty", "warn", 4, `${plural(empty.length, "internal link")} with no text`, "Search engines and screen readers learn nothing about where an empty link goes (often an icon or image with no alt).", "Give icon links an aria-label or the image an alt that describes the destination.", take(empty.map((l) => l.href)));
    }
    const generic = page.links.filter((l) => /^(click here|here|read more|more|learn more|this|link|continue|go)$/i.test(l.text));
    if (generic.length > 0) {
      push("links", "anchor-generic", "warn", 2, `${plural(generic.length, "link")} with generic text`, "“Click here” and “read more” tell search engines nothing about the page they point to.", "Use the destination's subject as the link text.", take([...new Set(generic.map((l) => `“${l.text}” → ${l.href}`))]));
    }
    const nofollowInternal = page.links.filter((l) => l.internal && /\bnofollow\b/.test(l.rel));
    if (nofollowInternal.length > 0) {
      push("links", "nofollow-internal", "warn", 3, `${plural(nofollowInternal.length, "internal link")} marked nofollow`, "Nofollow on your own links holds back your own pages.", "Remove rel=\"nofollow\" from internal links.", take(nofollowInternal.map((l) => l.href)));
    }
    if (url.protocol === "https:") {
      const insecure = internal.filter((l) => l?.startsWith("http://"));
      if (insecure.length > 0) push("links", "insecure-internal", "warn", 2, `${plural(insecure.length, "internal link")} to http://`, "Each one costs a redirect and leaks the insecure version.", "Link to https:// addresses (or relative paths).", take(insecure as string[]));
    }

    const outcome = (c: SiteSignals["linkChecks"][number]) => c.outcome ?? classifyLink(c.status);
    const broken = site.linkChecks.filter((c) => outcome(c) === "broken");
    const checked = site.linkChecks.filter((c) => outcome(c) === "ok" || outcome(c) === "broken");
    const unconfirmed = site.linkChecks.filter((c) => outcome(c) !== "ok" && outcome(c) !== "broken");
    const describe = (c: SiteSignals["linkChecks"][number]) => {
      const why = { restricted: "access refused", auth: "sign-in required", "rate-limited": "rate-limited", unavailable: "server error", unknown: "no answer in time", ok: "", broken: "" }[outcome(c)];
      return `${c.status ?? "—"} ${c.url} (${why})`;
    };
    if (site.linkChecks.length > 0) {
      if (broken.length > 0) {
        push("links", "broken", "fail", 7, `${plural(broken.length, "broken link")} among the ${site.linkChecks.length} we tested`, "These point to pages that don't exist (404 or 410) or to a domain that doesn't resolve. Broken links frustrate visitors and waste crawl.", "Fix the links or redirect the missing pages to their replacements.", take(broken.map((b) => `${b.status ?? "No such domain"} ${b.url}`), 10));
      } else if (checked.length > 0) {
        push("links", "broken", "pass", 7, `No broken links among the ${plural(checked.length, "link")} we could check`, "Every link that answered pointed to a page that exists.");
      }
      if (unconfirmed.length > 0) {
        push(
          "links",
          "links-unverified",
          "unverified",
          0,
          `${plural(unconfirmed.length, "link")} we couldn't check`,
          "These refused automated checks, need a sign-in, rate-limited us, had a server error or didn't answer in time. That is common for login pages and social networks and doesn't mean they are broken. Worth a manual click.",
          undefined,
          take(unconfirmed.map(describe), 10),
        );
      }
      const internalOk = site.linkChecks.filter((c) => c.internal && outcome(c) === "ok");
      // A redirect off the site (a platform's file CDN, a booking system) isn't something to relink.
      const sameSiteHost = (u: string) => new URL(u).hostname.replace(/^www\./, "") === url.hostname.replace(/^www\./, "");
      const redirectedInternal = internalOk.filter((c) => c.redirected && (!c.finalUrl || sameSiteHost(c.finalUrl)));
      if (redirectedInternal.length > 0) {
        push("links", "internal-redirects", "warn", 3, `${plural(redirectedInternal.length, "internal link")} of the ${internalOk.length} we checked go through a redirect`, "Each costs visitors and crawlers an extra round trip. Usually old addresses or a missing trailing slash.", "Link straight to the final address.", take(redirectedInternal.map((c) => c.url)));
      } else if (internalOk.length > 0) {
        push("links", "internal-redirects", "pass", 3, "Internal links point straight at their pages", "No redirects among the internal links we checked.");
      }
      const noindexed = (site.pages ?? []).filter((p) => p.noindex);
      if (noindexed.length > 0) {
        push("links", "links-noindex", "info", 0, `${plural(noindexed.length, "linked page")} marked noindex`, "Fine for sign-in or thank-you pages; worth checking if any should be found in search.", undefined, take(noindexed.map((p) => p.url)));
      }
    }
  }

  if (page && !blocked) {
    const contactable =
      page.phones.length > 0 || page.telLinks > 0 || page.links.some((l) => /^mailto:/i.test(l.href) || /contact|get in touch|enquir|book (an? |your )?(appointment|table|now|online)/i.test(`${l.text} ${l.href}`));
    if (!contactable) {
      push("links", "contact-path", "warn", 0, "No obvious way to get in touch from this page", "We found no phone number, email link or contact page link. Visitors who find you in search need one step to reach you, or the visit is wasted.", "Show a phone number and a link to your contact page in the header or footer of every page.");
    }
  }
  if (page && !blocked && page.phones.length > 0 && page.telLinks === 0) {
    push("links", "tap-to-call", "warn", 0, "The phone number can't be tapped to call", "Most local searches happen on phones. A number shown as plain text (or inside an image) has to be copied by hand, and some visitors won't bother.", `Wrap it in a link: <a href="tel:${page.phones[0].replace(/[^\d+]/g, "")}">${page.phones[0]}</a>.`, page.phones);
  }

  /* ---------- Images ---------- */

  if (page && page.images.length > 0) {
    const missingAlt = page.images.filter((i) => i.alt === null);
    if (missingAlt.length > 0) {
      push("images", "alt", "warn", 8, `${plural(missingAlt.length, "image")} of ${page.images.length} without alt text`, "Alt text is how search engines and screen readers understand images; it also helps images rank in image search.", "Describe each meaningful image in its alt; give decorative images alt=\"\".", take(missingAlt.map((i) => i.src || "(no src)")));
    } else {
      push("images", "alt", "pass", 8, `All ${plural(page.images.length, "image")} have alt attributes`, "Search engines and screen readers can tell what they show.");
    }
    const poorAlt = page.images.filter((i) => i.alt && (POOR_ALT.test(i.alt.trim()) || (i.src && /\d/.test(i.alt) && i.alt.trim().toLowerCase() === fileStem(i.src)) || /^[a-z]+[-_]?\d+$/i.test(i.alt.trim())));
    if (poorAlt.length > 0) {
      push("images", "alt-quality", "warn", 4, `${plural(poorAlt.length, "image")} with alt text that describes nothing`, "Alt text like “image”, “logo” or a file name gives search engines and screen readers nothing to go on.", "Describe what each image shows in a short phrase; for a logo, use the organisation's name.", take(poorAlt.map((i) => `alt="${i.alt}" on ${i.src || "(no src)"}`)));
    }
    const sampledImages = site.images ?? [];
    const missingImages = sampledImages.filter((i) => i.outcome === "broken");
    if (missingImages.length > 0) {
      push("images", "images-broken", "fail", 6, `${plural(missingImages.length, "image")} on the page ${missingImages.length === 1 ? "is" : "are"} missing`, "Visitors see a broken-image icon or a gap, and the image can't appear in Google Images.", "Restore the files or remove the references.", take(missingImages.map((i) => `${i.status ?? "No such domain"} ${i.url}`)));
    } else if (sampledImages.some((i) => i.outcome === "ok")) {
      push("images", "images-broken", "pass", 6, `The ${plural(sampledImages.filter((i) => i.outcome === "ok").length, "image")} we checked load`, "None is missing.");
    }
    const heavy = sampledImages.filter((i) => i.outcome === "ok" && i.bytes !== null && i.bytes > 500_000).sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
    if (heavy.length > 0) {
      push("images", "images-heavy", "warn", 4, `${plural(heavy.length, "image")} over 500 KB`, "Large images are the most common reason pages load slowly on phones, which costs visitors and Largest Contentful Paint.", "Resize images to the size they're shown at and serve WebP or AVIF; most are well under 200 KB.", take(heavy.map((i) => `${kb(i.bytes ?? 0)} ${i.url}`)));
    } else if (sampledImages.some((i) => i.outcome === "ok" && i.bytes !== null)) {
      push("images", "images-heavy", "pass", 4, "No oversized images among those we checked", "Each was under 500 KB.");
    }
    const unsized = page.images.filter((i) => !i.sized);
    if (unsized.length > 0) {
      // A note: modern sites often size images in CSS, and the layout shift that matters is measured by Lighthouse and Core Web Vitals.
      push("images", "dimensions", "info", 0, `${plural(unsized.length, "image")} without width and height`, "Without dimensions the browser can't reserve space, so the layout jumps as images load (Cumulative Layout Shift).", "Set width and height attributes (CSS can still make them responsive).", take(unsized.map((i) => i.src || "(no src)")));
    } else {
      push("images", "dimensions", "pass", 0, "Every image has width and height", "The browser reserves their space before they load.");
    }
    if (page.images.length > 6 && !page.images.some((i) => i.lazy)) {
      push("images", "lazy", "warn", 2, "No images are lazy-loaded", "Images far down the page download before the visitor scrolls to them, slowing the first view.", "Add loading=\"lazy\" to images below the fold (never to the main image at the top).");
    }
    const legacy = page.images.filter((i) => /\.(jpe?g|png|gif|bmp)(\?|$)/i.test(i.src));
    if (legacy.length > 0 && legacy.length === page.images.filter((i) => i.src).length) {
      push("images", "formats", "info", 0, "Images use older formats", "WebP and AVIF are usually 25–50% smaller than JPEG or PNG at the same quality.", "Serve WebP or AVIF (most CDNs and frameworks can do this automatically).");
    }
  } else if (page) {
    push("images", "none", "info", 0, "No images in the HTML", "Nothing to check. Images can help a page appear in image search and Discover.");
  }

  /* ---------- Structured data ---------- */

  if (page) {
    const invalid = page.jsonLd.filter((j) => j.error);
    if (invalid.length > 0) {
      push("structured", "jsonld-invalid", "fail", 6, `${plural(invalid.length, "JSON-LD block")} could not be parsed`, "Search engines skip structured data that isn't valid JSON.", "Fix the syntax; Google's Rich Results Test shows where it breaks.", take(invalid.map((j) => j.error ?? "")));
    }
    const nodes = page.jsonLd.flatMap((j) => schemaNodes(j.value));
    const types = [...new Set([...nodes.flatMap(typesOf), ...page.microdataTypes])];
    const noContext = page.jsonLd
      .filter((j) => !j.error)
      .flatMap((j) => (Array.isArray(j.value) ? j.value : [j.value]))
      .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !JSON.stringify((v as Record<string, unknown>)["@context"] ?? "").includes("schema.org"));
    if (noContext.length > 0) {
      push("structured", "jsonld-context", "warn", 3, `${plural(noContext.length, "JSON-LD block")} without a schema.org @context`, "Without \"@context\": \"https://schema.org\" the properties don't refer to schema.org's vocabulary, so search engines can't interpret them.", "Add \"@context\": \"https://schema.org\" to the top of each JSON-LD block.", take(noContext.map((v) => String(v["@type"] ?? "(no @type)"))));
    }
    if (types.length === 0 && invalid.length === 0) {
      push("structured", "schema", "warn", 4, "No structured data", "Structured data isn't a ranking factor, but it tells search engines plainly what the page is and who is behind it, and it is how pages qualify for rich results (breadcrumbs, products, events, recipes).", "Add JSON-LD: Organization on the homepage, plus the type that fits each page (Article, Product, BreadcrumbList).");
    } else if (types.length > 0) {
      push("structured", "schema", "pass", 4, `Structured data found: ${types.join(", ")}`, "Search engines can read what the page describes.");
    }

    // Eligibility for Google's rich results (lib/seo-audit/schema-rules.ts), JSON-LD only.
    const ineligible: string[] = [];
    const thin: string[] = [];
    let judged = 0;
    for (const node of nodes) {
      for (const type of typesOf(node)) {
        const gaps = richResultGaps(type, node);
        if (!gaps) continue;
        judged += 1;
        if (gaps.missingRequired.length > 0) ineligible.push(`${type} (${gaps.rule.feature}): needs ${gaps.missingRequired.join(", ")}`);
        else if (gaps.missingRecommended.length > 0) thin.push(`${type}: could add ${gaps.missingRecommended.join(", ")}`);
      }
    }
    if (ineligible.length > 0) {
      push("structured", "schema-fields", "warn", 4, "Some structured data can't earn its rich result", "Google requires these properties before it can show the rich result for the type. The markup is still read, and this doesn't affect ranking.", "Add the missing properties, then check the page with Google's Rich Results Test.", take(ineligible));
    } else if (judged > 0) {
      push("structured", "schema-fields", "pass", 4, "Structured data has every property Google requires", "Each type Google shows a rich result for carries its required properties. Eligibility makes a rich result possible, never guaranteed.");
    }
    if (thin.length > 0) {
      push("structured", "schema-recommended", "info", 0, "Recommended properties you could add", "Google lists these as recommended, not required: they make a richer result possible.", undefined, take(thin));
    }
    const retired = types.filter((t) => t in RETIRED);
    if (retired.length > 0) {
      push("structured", "schema-retired", "info", 0, `Markup Google no longer shows rich results for: ${retired.join(", ")}`, "The markup does no harm, and other services may still read it.", undefined, retired.map((t) => `${t}: ${RETIRED[t]}`));
    }
    if (url.pathname === "/" && !types.some((t) => t === "Organization" || t === "LocalBusiness" || t.endsWith("Business") || t === "Person")) {
      push("structured", "schema-org", "warn", 3, "The homepage doesn't describe the organisation", "Organization markup (name, logo, sameAs links to your profiles) helps Google show the right name, logo and knowledge panel.", "Add Organization JSON-LD with name, url, logo and sameAs.");
    }
    const hasAddress = nodes.some((n) => n.address !== undefined && n.address !== null && n.address !== "");
    if (url.pathname === "/" && page.postcode && !types.some((t) => LOCAL_TYPES.test(t)) && !hasAddress) {
      push(
        "structured",
        "schema-local",
        "warn",
        2,
        "The homepage shows an address but no LocalBusiness markup",
        "LocalBusiness markup (name, address, phone, opening hours) tells Google exactly where you are and when you're open, which supports local results and your business details in Search and Maps.",
        "Add LocalBusiness JSON-LD (or its most specific type, such as Plumber or InsuranceAgency) matching the address on the page and in your Google Business Profile.",
        [`Postcode on the page: ${page.postcode}`, ...(page.phones.length ? [`Phone: ${page.phones[0]}`] : [])],
      );
    }
  }

  /* ---------- Social ---------- */

  if (page) {
    const og = page.social;
    const missing = ["og:title", "og:description", "og:image", "og:url", "og:type"].filter((k) => !og[k]);
    if (missing.length === 0) push("social", "og", "pass", 5, "Open Graph tags are complete", "Shares on LinkedIn, Facebook, Slack and messaging apps show a proper title, description and image.");
    // Sharing, not search: a missing title or image spoils the preview; the rest platforms can infer.
    else push("social", "og", missing.includes("og:image") || missing.includes("og:title") ? "warn" : "info", 5, `Open Graph tags missing: ${missing.join(", ")}`, "Without them, shared links show whatever the platform guesses, often no image.", "Add the missing og: tags to the head; use a 1200×630 image.", missing);
    if (og["og:image"] && !/^https?:\/\//i.test(og["og:image"])) {
      push("social", "og-image-url", "warn", 3, "og:image is not an absolute URL", "Most platforms ignore relative image URLs in Open Graph tags.", "Use the full https:// address of the image.", [og["og:image"]]);
    }
    if (site.ogImage) {
      const { outcome, status, contentType } = site.ogImage;
      if (outcome === "broken") push("social", "og-image-live", "fail", 4, `The share image (og:image) is missing (${status ?? "no such domain"})`, "Shared links will show no picture, which costs most of their clicks.", "Point og:image at an image that exists, ideally 1200×630.", [site.ogImage.url]);
      else if (outcome === "ok" && contentType && !/^image\//i.test(contentType)) push("social", "og-image-live", "fail", 4, `The share image (og:image) is not an image (${contentType.split(";")[0]})`, "Platforms can't show a page as a picture, so shared links appear without one.", "Point og:image at the image file itself.", [site.ogImage.url]);
      else if (outcome === "ok") push("social", "og-image-live", "pass", 4, "The share image loads", "Platforms can fetch it when the page is shared.", undefined, [site.ogImage.url]);
      else push("social", "og-image-live", "unverified", 0, "We couldn't check the share image", "It refused our request, didn't answer in time, or needs the “?” part of its address, which our checker never sends; platforms may still fetch it.", undefined, [`${status ?? "—"} ${site.ogImage.url}`]);
    }
    if (!og["twitter:card"]) push("social", "twitter", "info", 0, "No twitter:card tag", "X uses it to choose the card for shared links, and may show a small card or none without it.", "Add <meta name=\"twitter:card\" content=\"summary_large_image\">.");
    else push("social", "twitter", "pass", 0, `twitter:card is ${og["twitter:card"]}`, "Shares on X get a proper card.");
  }

  return findings;
}

/**
 * An indexing restriction Lighthouse saw on the rendered page that the page as served didn't show. Null
 * when there is none, or when a confirmed restriction of ours already says so. Confirmed only when a
 * robots or googlebot meta tag in the rendered page of this same address says noindex (or names a past
 * date): Google renders pages too, and obeys a tag a script added. Anything else (a header or robots.txt
 * our request didn't get, another address) is left unconfirmed: that answer may have been for that test alone.
 */
function renderedFinding(perf: PerformanceReport, base: Finding[], pageUrl: string | null): Finding | null {
  const seen = perf.indexing;
  if (!seen || base.some((f) => f.critical && f.severity === "fail")) return null;
  const address = (u: string | null) => {
    try {
      const clean = withoutTracking(new URL(u ?? ""));
      clean.hash = "";
      return clean.href;
    } catch {
      return null;
    }
  };
  const tags = seen.meta.filter((m) => keepsOut(googleDirectives([m.content])));
  const samePage = address(pageUrl) !== null && address(seen.url) === address(pageUrl);
  const evidence = [...seen.meta.map((m) => `Rendered page: <meta name="${m.name}" content="${m.content}">`), ...seen.other.map((o) => `Lighthouse: ${o}`), ...(samePage ? [] : [`Tested page: ${seen.url ?? "unknown"}`])];
  const common = { id: "noindex-rendered", category: "indexing" as const, evidence };
  if (tags.length > 0 && samePage) {
    return {
      ...common,
      severity: "fail",
      weight: 10,
      critical: true,
      title: "Once loaded, the page tells Google not to index it (noindex)",
      detail: "Google's own test found this robots tag in the page after its scripts ran; we didn't find one in the page as served. Google renders pages the same way and obeys the tag, so the page will not appear in search results.",
      fix: "Find the script, app or plugin that adds the robots tag and stop it on pages that should be found. Confirm with URL Inspection in Search Console.",
    };
  }
  return {
    ...common,
    severity: "unverified",
    weight: 0,
    doubt: true,
    title: "Google's test met an indexing restriction we couldn't confirm",
    detail: `Lighthouse reported that the page may be blocked from indexing, but ${samePage ? "the page and robots.txt we were given show no such rule" : "it ended on a different address from ours"}. Servers sometimes answer tests differently, so this isn't proof that Googlebot is blocked.`,
    fix: "Run “Test live URL” in Search Console's URL Inspection to see what Googlebot gets.",
  };
}

/**
 * Findings from PageSpeed Insights. `base` is what the audit had already found on the page and `pageUrl`
 * its address, so that nothing Lighthouse repeats is counted a second time.
 */
export function performanceFindings(perf: PerformanceReport, base: Finding[] = [], pageUrl: string | null = null): Finding[] {
  const findings: Finding[] = [];
  const rendered = renderedFinding(perf, base, pageUrl);
  if (rendered) findings.push(rendered);
  const score = perf.scores.performance;
  if (score !== null) {
    // Lighthouse's own bands: 90+ green, 50–89 orange, under 50 red.
    const severity: Severity = score >= 90 ? "pass" : score >= 50 ? "warn" : "fail";
    findings.push({
      id: "lighthouse",
      category: "performance",
      severity,
      weight: 10,
      title: `Mobile performance score: ${score}`,
      detail: `Google Lighthouse's score on a simulated mid-range phone on a slow 4G connection, the way most visitors arrive. 90 or more is good, 50–89 needs improvement, under 50 is poor${severity === "fail" ? ": visitors on phones wait long enough that many leave before the page loads" : ""}.`,
      ...(severity !== "pass" ? { fix: "Start with the biggest opportunities listed under Performance." } : {}),
    });
  }
  const seo = perf.scores.seo;
  if (seo !== null) {
    const all = perf.seoIssues ?? [];
    const reported = new Set([...base, ...findings].filter((f) => f.severity === "fail" || f.severity === "warn").map((f) => f.id));
    const issues = all.filter((i) => !LIGHTHOUSE_COVERED[i.id]?.some((id) => reported.has(id)));
    const repeated = all.length - issues.length;
    // Lighthouse's bands again; any failed check is at least a recommendation. When findings above already
    // cover some, its score is partly about them, so only what is left is judged (a note when nothing is).
    const severity: Severity = repeated > 0 ? (issues.length > 0 ? "warn" : "info") : seo < 50 ? "fail" : seo < 90 || issues.length > 0 ? "warn" : "pass";
    findings.push({
      id: "lighthouse-seo",
      category: "technical",
      severity,
      weight: severity === "info" ? 0 : 4,
      title: issues.length === 0 ? `Lighthouse SEO checks: ${seo}` : `Lighthouse SEO checks: ${seo}, ${plural(issues.length, repeated > 0 ? "other check" : "check")} failed`,
      detail: `Google Lighthouse's own SEO checks on the page after it renders on a phone: crawlable links, descriptive link text, valid hreflang and the like.${repeated > 0 ? ` ${plural(repeated, "failed check")} ${repeated === 1 ? "repeats" : "repeat"} a finding of ours, so ${repeated === 1 ? "it isn't" : "they aren't"} counted again here.` : ""}`,
      ...(issues.length > 0 ? { fix: "Fix each failed check listed; PageSpeed Insights shows the elements involved.", evidence: issues.map((i) => i.title) } : {}),
    });
  }
  const overall = perf.field?.overall;
  if (perf.field && !overall) {
    findings.push({
      id: "cwv",
      category: "performance",
      severity: "unverified",
      weight: 0,
      title: "Google gave no overall Core Web Vitals rating",
      detail: "It has some data from real visitors, listed here, but not enough to say whether the page passes.",
      evidence: perf.field.metrics.map((m) => `${m.label}: ${m.display}${m.rating ? ` (${m.rating})` : ""}`),
    });
  } else if (perf.field) {
    findings.push({
      id: "cwv",
      category: "performance",
      severity: overall === "good" ? "pass" : overall === "poor" ? "fail" : "warn",
      weight: 10,
      title: overall === "good" ? "Core Web Vitals pass for real visitors" : "Core Web Vitals don't pass for real visitors",
      detail: `From the Chrome UX Report: how real Chrome users experienced ${perf.field.scope === "url" ? "this page" : "this site"} over the last 28 days. This is what Google's page experience signals use.`,
      ...(overall !== "good" ? { fix: "Improve the metrics rated average or poor; Largest Contentful Paint is usually the place to start." } : {}),
      evidence: perf.field.metrics.map((m) => `${m.label}: ${m.display}${m.rating ? ` (${m.rating})` : ""}`),
    });
  } else {
    findings.push({
      id: "cwv",
      category: "performance",
      severity: "info",
      weight: 0,
      title: "Not enough real-visitor data for Core Web Vitals",
      detail: "Google publishes field data only for pages and sites with enough Chrome traffic. Until then, the lab metrics are the best guide.",
    });
  }
  return findings;
}
