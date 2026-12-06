import type { ParsedPage } from "./page";
import { isAllowed, parseRobots, type Robots } from "./robots";
import type { CategoryKey, Finding, PerformanceReport, RedirectHop, Severity } from "./types";

/*
 * Every check the audit makes, as one pure function from what was fetched to a list of findings.
 * Thresholds follow Google Search Central's guidance where it gives one; elsewhere they are common
 * practice, and the wording says "usually" rather than claiming a rule. Pure, so tests run it directly.
 */

export interface FetchedPage {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  redirects: RedirectHop[];
  htmlBytes: number;
  transferBytes: number;
  truncated: boolean;
  ttfbMs: number;
}

export interface SiteSignals {
  robots: { url: string; status: number | null; text: string | null };
  sitemap: { url: string; status: number | null; kind: "urlset" | "index" | "invalid"; urlCount: number; listsPage: boolean | null; source: "robots" | "default" } | null;
  /** What http:// on the same host does. */
  http: { status: number | null; location: string | null } | null;
  /** The www./bare twin of the host. */
  twin: { host: string; status: number | null; finalUrl: string | null } | null;
  /** HEAD/GET results for a sample of the page's links. */
  linkChecks: { url: string; status: number | null; internal: boolean }[];
}

type Push = (category: CategoryKey, id: string, severity: Severity, weight: number, title: string, detail: string, fix?: string, evidence?: string[], critical?: boolean) => void;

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

/** Fields Google needs (or strongly recommends) before a type can earn a rich result. */
const SCHEMA_REQUIREMENTS: Record<string, string[]> = {
  Organization: ["name", "url"],
  WebSite: ["name", "url"],
  Article: ["headline", "author", "datePublished", "image"],
  BlogPosting: ["headline", "author", "datePublished", "image"],
  NewsArticle: ["headline", "author", "datePublished", "image"],
  Product: ["name", "offers|review|aggregateRating"],
  BreadcrumbList: ["itemListElement"],
  FAQPage: ["mainEntity"],
  LocalBusiness: ["name", "address"],
  Event: ["name", "startDate", "location"],
  Recipe: ["name", "image"],
  JobPosting: ["title", "description", "datePublished", "hiringOrganization"],
  VideoObject: ["name", "thumbnailUrl", "uploadDate"],
  Review: ["itemReviewed", "author", "reviewRating"],
  SoftwareApplication: ["name", "offers|aggregateRating|review"],
  Course: ["name", "description", "provider"],
};

/** Every node with an @type in a JSON-LD value (arrays and @graph flattened). */
export function schemaNodes(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(schemaNodes);
  if (!value || typeof value !== "object") return [];
  const node = value as Record<string, unknown>;
  const own = "@type" in node ? [node] : [];
  return [...own, ...("@graph" in node ? schemaNodes(node["@graph"]) : [])];
}

const typesOf = (node: Record<string, unknown>) => (Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]]).filter((t): t is string => typeof t === "string");

function parseRobotsDirectives(values: string[]): Set<string> {
  const set = new Set<string>();
  for (const value of values) {
    for (const part of value.toLowerCase().split(",")) {
      // X-Robots-Tag may name an agent ("googlebot: noindex"); only general and Google ones count.
      const [agentOrDirective, rest] = part.includes(":") && !/^\s*(max-|unavailable_after)/.test(part) ? part.split(/:([\s\S]*)/) : [null, part];
      if (agentOrDirective && !/^\s*(googlebot|\*)\s*$/.test(agentOrDirective) && rest !== undefined) continue;
      const directive = (rest ?? agentOrDirective ?? "").trim();
      if (directive) set.add(directive);
    }
  }
  if (set.has("none")) {
    set.add("noindex");
    set.add("nofollow");
  }
  return set;
}

export function auditFindings(fetched: FetchedPage, page: ParsedPage | null, site: SiteSignals): Finding[] {
  const findings: Finding[] = [];
  const push: Push = (category, id, severity, weight, title, detail, fix, evidence, critical) =>
    findings.push({ id, category, severity, weight, title, detail, ...(fix && severity !== "pass" ? { fix } : {}), ...(evidence?.length ? { evidence } : {}), ...(critical ? { critical } : {}) });

  const url = new URL(fetched.finalUrl);
  const contentType = (fetched.headers["content-type"] ?? "").toLowerCase();

  /* ---------- Indexing ---------- */

  if (fetched.status >= 200 && fetched.status < 300) {
    push("indexing", "status", "pass", 10, `The page answers ${fetched.status} OK`, "Search engines can fetch it and consider it for their index.");
  } else {
    push(
      "indexing",
      "status",
      "fail",
      10,
      `The page answers with HTTP ${fetched.status}`,
      fetched.status >= 500
        ? "Server errors stop the page being indexed, and repeated ones make Google crawl the whole site more slowly."
        : "Pages that answer with an error code are dropped from search results.",
      "Make the URL answer 200 with its content, or redirect it (301) to the page that replaced it.",
      undefined,
      true,
    );
  }

  if (fetched.redirects.length === 0) {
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
      [...fetched.redirects.map((h) => `${h.status} ${h.url}`), `200 ${fetched.finalUrl}`],
    );
  }
  const temporary = fetched.redirects.filter((h) => h.status === 302 || h.status === 307);
  if (temporary.length > 0) {
    push("indexing", "redirect-type", "warn", 2, "Temporary redirects (302/307) on the way", "A temporary redirect tells search engines the old address will return, so the move is not consolidated as quickly as with a permanent one.", "Use 301 or 308 for permanent moves.", temporary.map((h) => `${h.status} ${h.url}`));
  }

  if (!page) {
    push(
      "indexing",
      "content-type",
      "fail",
      8,
      "The address does not return an HTML page",
      `It returned ${contentType || "no content type"}, so there is no page to read titles, headings or links from.`,
      "Audit a web page URL, such as your homepage.",
      undefined,
      true,
    );
  }

  const directives = parseRobotsDirectives([...(page?.robotsMeta ?? []), ...(fetched.headers["x-robots-tag"] ? [fetched.headers["x-robots-tag"]] : [])]);
  if (directives.has("noindex")) {
    push(
      "indexing",
      "noindex",
      "fail",
      10,
      "The page tells search engines not to index it (noindex)",
      "With noindex in a robots meta tag or the X-Robots-Tag header, the page will not appear in search results at all.",
      "Remove noindex if this page should be found in search. Keep it only on pages you deliberately hide.",
      [...(page?.robotsMeta ?? []).map((v) => `<meta name="robots" content="${v}">`), ...(fetched.headers["x-robots-tag"] ? [`X-Robots-Tag: ${fetched.headers["x-robots-tag"]}`] : [])],
      true,
    );
  } else {
    push("indexing", "noindex", "pass", 10, "The page allows indexing", "No noindex directive in a robots meta tag or the X-Robots-Tag header.");
  }
  if (directives.has("nofollow")) {
    push("indexing", "nofollow", "warn", 4, "The page asks search engines not to follow its links (nofollow)", "Links on this page pass no signals to the pages they point to, including your own.", "Remove nofollow from the robots directives unless it is deliberate.");
  }

  let robots: Robots | null = null;
  if (site.robots.status === null) {
    push("indexing", "robots", "warn", 5, "robots.txt could not be fetched", "We could not reach robots.txt, so we cannot say whether crawlers are allowed in.", "Check that /robots.txt answers quickly with 200 (or 404 when you have none).", [site.robots.url]);
  } else if (site.robots.status >= 500) {
    push(
      "indexing",
      "robots",
      "fail",
      8,
      `robots.txt answers with a server error (${site.robots.status})`,
      "Google treats a robots.txt that fails with 5xx as a block on the whole site until it answers again.",
      "Make /robots.txt answer 200, or 404 if you don't need one.",
      [site.robots.url],
      true,
    );
  } else if (site.robots.status >= 400) {
    push("indexing", "robots", "info", 0, "No robots.txt", "Without one, crawlers may fetch everything. That is fine, but a robots.txt is also where you point crawlers at your sitemap.", "Add a /robots.txt with a Sitemap: line.", [site.robots.url]);
  } else if (site.robots.text !== null) {
    robots = parseRobots(site.robots.text);
    const pathWithQuery = url.pathname + url.search;
    const google = isAllowed(robots, "googlebot", pathWithQuery);
    if (!google.allowed) {
      push(
        "indexing",
        "robots",
        "fail",
        10,
        "robots.txt blocks Googlebot from this page",
        "Google cannot crawl the page, so it cannot read its content; it may still list the bare URL, with no description.",
        "Remove or narrow the rule that matches this path.",
        [google.rule ?? "", site.robots.url].filter(Boolean),
        true,
      );
    } else {
      push("indexing", "robots", "pass", 8, "robots.txt lets Googlebot crawl this page", google.rule ? `The deciding rule is “${google.rule}”.` : "No rule in robots.txt matches this page.", undefined, [site.robots.url]);
    }
    const bing = isAllowed(robots, "bingbot", pathWithQuery);
    if (google.allowed && !bing.allowed) {
      push("indexing", "robots-bing", "warn", 3, "robots.txt blocks Bing from this page", "Bing also powers results in other search engines and in several AI assistants.", "Check the rules in the Bingbot group.", [bing.rule ?? ""]);
    }
  }

  if (site.sitemap && site.sitemap.kind !== "invalid" && site.sitemap.status !== null && site.sitemap.status < 300) {
    const what = site.sitemap.kind === "index" ? `a sitemap index of ${plural(site.sitemap.urlCount, "sitemap")}` : `${plural(site.sitemap.urlCount, "URL")}`;
    push("indexing", "sitemap", "pass", 5, `XML sitemap found (${what})`, site.sitemap.source === "robots" ? "It is declared in robots.txt, where every crawler can find it." : "Found at the default location.", undefined, [site.sitemap.url]);
    if (site.sitemap.source === "default") {
      push("indexing", "sitemap-robots", "warn", 2, "The sitemap is not declared in robots.txt", "Search engines you have not submitted it to find it fastest from a Sitemap: line in robots.txt.", `Add “Sitemap: ${site.sitemap.url}” to robots.txt.`);
    }
    if (site.sitemap.listsPage === false) {
      push("indexing", "sitemap-page", "info", 0, "This page is not in the sitemap", "That is fine for pages you don't want found; for important pages, listing them helps search engines notice changes.", "List every indexable page you care about in the sitemap.");
    }
  } else if (site.sitemap && site.sitemap.kind === "invalid") {
    push("indexing", "sitemap", "fail", 5, "The sitemap is not valid XML", "Search engines ignore a sitemap they cannot parse.", "Generate the sitemap with your CMS or framework and check it against the sitemap protocol.", [site.sitemap.url]);
  } else {
    push("indexing", "sitemap", "warn", 5, "No XML sitemap found", "Without one, search engines find pages only by following links, which is slower for new and deep pages.", "Publish /sitemap.xml and declare it in robots.txt.");
  }

  if (page) {
    const canonicals = page.canonicals.filter(Boolean);
    const headerCanonical = /<([^>]+)>\s*;\s*rel="?canonical"?/i.exec(fetched.headers.link ?? "")?.[1];
    if (headerCanonical) canonicals.push(headerCanonical);
    if (canonicals.length === 0) {
      push("indexing", "canonical", "warn", 6, "No canonical URL", "A canonical tag tells search engines which address is the original when the same page is reachable at several (tracking parameters, www, trailing slashes).", `Add <link rel="canonical" href="${fetched.finalUrl}"> to the head.`);
    } else {
      const resolved = [...new Set(canonicals.map((c) => { try { const u = new URL(c, url); u.hash = ""; return u.href; } catch { return c; } }))];
      if (resolved.length > 1) {
        push("indexing", "canonical", "fail", 6, "Conflicting canonical URLs", "When a page names more than one canonical, search engines ignore them all.", "Keep exactly one canonical.", resolved);
      } else if (resolved[0] === url.href) {
        push("indexing", "canonical", "pass", 6, "The canonical URL points to this page", "Search engines are told this address is the original.", undefined, resolved);
      } else {
        const target = new URL(resolved[0]);
        const trivial = target.hostname.replace(/^www\./, "") === url.hostname.replace(/^www\./, "") && target.pathname.replace(/\/$/, "") === url.pathname.replace(/\/$/, "") && target.search === url.search;
        push(
          "indexing",
          "canonical",
          "warn",
          6,
          trivial ? "The canonical URL differs slightly from this address" : "The canonical URL points to a different page",
          trivial
            ? "Protocol, www or a trailing slash differ. Search engines get mixed signals about which version to index."
            : "This page asks to be treated as a copy of another page, so the other one will be indexed instead. That is right for duplicates and wrong for original pages.",
          trivial ? "Make the canonical match the exact final URL of the page." : "If this page is original, point the canonical to itself.",
          [resolved[0]],
        );
      }
      if (url.protocol === "https:" && resolved.some((c) => c.startsWith("http://"))) {
        push("indexing", "canonical-https", "warn", 3, "The canonical URL uses http://", "An insecure canonical on a secure page sends search engines to the http version.", "Use the https address in the canonical.");
      }
    }

    if (page.hreflang.length > 0) {
      const invalid = page.hreflang.filter((h) => !HREFLANG.test(h.lang));
      const self = page.hreflang.some((h) => { try { return new URL(h.href, url).href === url.href; } catch { return false; } });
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

  /* ---------- Content ---------- */

  if (page) {
    const [title] = page.titles;
    if (!title) {
      push("content", "title", "fail", 10, "The page has no title", "The title is the headline of your search result and one of the strongest signals of what the page is about.", "Add a unique <title> of roughly 30–60 characters (under about 600 px) that leads with what the page offers.");
    } else if (title.length < 30) {
      push("content", "title", "warn", 10, `The title is short (${title.length} characters)`, "Short titles waste the space search results give you and often lack the words people search for.", "Aim for about 30–60 characters: the page's subject, then your brand.", [title]);
    } else if (titlePixels(title) > TITLE_MAX_PX) {
      push("content", "title", "warn", 10, `The title is likely cut off in results (${title.length} characters, about ${titlePixels(title)} px)`, `Google cuts desktop titles at about ${TITLE_MAX_PX} pixels, so the end may not show.`, "Put the important words first and trim the title until it fits.", [title]);
    } else {
      push("content", "title", "pass", 10, `The title is a good length (${title.length} characters, about ${titlePixels(title)} px)`, `Long enough to describe the page, short enough to show in full (Google allows about ${TITLE_MAX_PX} px).`, undefined, [title]);
    }
    if (page.titles.length > 1) push("content", "title-multiple", "warn", 3, `The page has ${page.titles.length} title tags`, "Browsers and search engines use only one, and which one is not guaranteed.", "Keep a single <title> in the head.", page.titles);

    const [description] = page.descriptions;
    if (!description) {
      push("content", "description", "warn", 6, "No meta description", "Without one, search engines write the snippet from the page text, which may not sell the click.", "Write a unique description of about 70–160 characters that says what the visitor gets.");
    } else if (description.length < 70) {
      push("content", "description", "warn", 6, `The meta description is short (${description.length} characters)`, "There is room to say more about why someone should click.", "Aim for about 70–160 characters.", [description]);
    } else if (description.length > 160) {
      push("content", "description", "warn", 6, `The meta description is long (${description.length} characters)`, "Search results usually cut snippets at about 160 characters on desktop, less on mobile.", "Keep the important part within the first 150 characters.", [description]);
    } else {
      push("content", "description", "pass", 6, `The meta description is a good length (${description.length} characters)`, "Search engines may use it as your snippet.", undefined, [description]);
    }
    if (page.descriptions.length > 1) push("content", "description-multiple", "warn", 2, `The page has ${page.descriptions.length} meta descriptions`, "Only one is used.", "Keep a single meta description.");
    if (title && description && title.toLowerCase() === description.toLowerCase()) {
      push("content", "description-duplicate", "warn", 2, "The description repeats the title", "The snippet adds nothing to the headline above it.", "Write the description as the reason to click.");
    }

    const h1s = page.headings.filter((h) => h.level === 1);
    if (h1s.length === 0) {
      push("content", "h1", "fail", 7, "No H1 heading", "The main heading tells readers and search engines what the page is about.", "Give the page one H1 that states its subject.");
    } else if (h1s.every((h) => !h.text)) {
      push("content", "h1", "fail", 7, "The H1 heading is empty", "An empty heading (often an image or logo with no text) says nothing about the page.", "Put the page's subject in the H1 as text.");
    } else if (h1s.length > 1) {
      push("content", "h1", "warn", 7, `${h1s.length} H1 headings`, "Several H1s are allowed, but one clear main heading makes the page's subject unambiguous.", "Keep one H1 and make the others H2.", h1s.map((h) => h.text));
    } else {
      push("content", "h1", "pass", 7, "One H1 heading", "The page has a single, clear main heading.", undefined, [h1s[0].text]);
    }

    const skips: string[] = [];
    page.headings.reduce((previous, h) => {
      if (h.level > previous + 1 && previous > 0) skips.push(`H${previous} → H${h.level}: “${h.text.slice(0, 60)}”`);
      return h.level;
    }, 0);
    if (skips.length > 0) {
      push("content", "heading-order", "warn", 3, "Heading levels are skipped", "Jumping from H2 to H4 breaks the outline screen readers and search engines read the page by.", "Step down one level at a time; style headings with CSS, not by level.", take(skips));
    } else if (page.headings.length > 1) {
      push("content", "heading-order", "pass", 3, "Headings form a clean outline", `${plural(page.headings.length, "heading")}, no levels skipped.`);
    }

    if (page.wordCount < 100) {
      push("content", "words", "warn", 6, `Very little text in the HTML (${plural(page.wordCount, "word")})`, "There is little for search engines to understand the page from. If the text appears after JavaScript runs, see the rendering note under Technical.", "Make sure the page's main content is in the HTML and says what visitors need to know.");
    } else if (page.wordCount < 300) {
      push("content", "words", "warn", 6, `Thin content (${plural(page.wordCount, "word")})`, "There is no word count Google ranks by, but pages this short often don't answer the searcher's question fully.", "Cover the topic as fully as a visitor would need.");
    } else {
      push("content", "words", "pass", 6, `${page.wordCount.toLocaleString("en-GB")} words of text`, "Enough content for search engines to understand the page.");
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
    push("technical", "https", "pass", 8, "Served over HTTPS", "HTTPS is a confirmed ranking signal and browsers flag pages without it as not secure.");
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
  const hsts = fetched.headers["strict-transport-security"];
  if (url.protocol === "https:") {
    if (hsts && /max-age=\d+/i.test(hsts)) push("technical", "hsts", "pass", 1, "HSTS is enabled", "Browsers go straight to https for this site.", undefined, [hsts]);
    else push("technical", "hsts", "warn", 1, "No HSTS header", "Strict-Transport-Security makes browsers skip the insecure first request on return visits.", "Send Strict-Transport-Security: max-age=31536000 once every subdomain works over HTTPS.");
  }

  const cacheHit = [fetched.headers["x-vercel-cache"], fetched.headers["cf-cache-status"], fetched.headers["x-cache"], fetched.headers["x-nextjs-cache"]].some((v) => /\bHIT\b/i.test(v ?? ""));
  if (fetched.ttfbMs >= 800 && cacheHit) {
    push("technical", "ttfb", "pass", 6, `Served from a CDN cache (first byte in ${(fetched.ttfbMs / 1000).toFixed(1)} s from our server)`, "The page came straight from a cache, so the wait we measured is the distance between our server and the nearest cache, not your server's work. Visitors near a cache location get it much faster.");
  } else if (fetched.ttfbMs < 800) {
    push("technical", "ttfb", "pass", 6, `The server answered in ${fetched.ttfbMs} ms`, "Time to first byte from our server; under 0.8 s is what web.dev calls good.");
  } else if (fetched.ttfbMs < 1800) {
    push("technical", "ttfb", "warn", 6, `The server took ${(fetched.ttfbMs / 1000).toFixed(1)} s to answer`, "A slow first byte delays everything else on the page and can make crawling slower. (Measured once, from our server, so distance and a cold cache count.)", "Cache rendered pages or put them behind a CDN; check slow database queries or plugins.");
  } else {
    push("technical", "ttfb", "fail", 6, `The server took ${(fetched.ttfbMs / 1000).toFixed(1)} s to answer`, "Very slow responses hurt Largest Contentful Paint and can reduce how much Google crawls.", "Cache rendered pages or put them behind a CDN; check slow database queries or plugins.");
  }

  const encoding = fetched.headers["content-encoding"];
  if (page && fetched.htmlBytes > 1400) {
    if (encoding && /gzip|br|zstd|deflate/i.test(encoding)) push("technical", "compression", "pass", 3, `HTML is compressed (${encoding})`, `${(fetched.transferBytes / 1024).toFixed(0)} KB over the wire for ${(fetched.htmlBytes / 1024).toFixed(0)} KB of HTML.`);
    else push("technical", "compression", "warn", 3, "HTML is sent uncompressed", "Compression usually cuts HTML to a quarter of its size, which speeds up every visit.", "Turn on Brotli or gzip on the server or CDN.");
  }
  if (fetched.htmlBytes > 1_000_000) {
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
    const empty = page.links.filter((l) => l.url && !l.text);
    if (empty.length > 0) {
      push("links", "anchor-empty", "warn", 4, `${plural(empty.length, "link")} with no text`, "Search engines and screen readers learn nothing about where an empty link goes (often an icon or image with no alt).", "Give icon links an aria-label or the image an alt that describes the destination.", take(empty.map((l) => l.href)));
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

    const broken = site.linkChecks.filter((c) => c.status !== null && c.status >= 400);
    const unreachable = site.linkChecks.filter((c) => c.status === null);
    if (site.linkChecks.length > 0) {
      if (broken.length > 0) {
        push("links", "broken", "fail", 7, `${plural(broken.length, "broken link")} among the ${site.linkChecks.length} we tested`, "Links to missing pages frustrate visitors and waste crawl.", "Fix the links or redirect the missing pages to their replacements.", take(broken.map((b) => `${b.status} ${b.url}`), 10));
      } else {
        push("links", "broken", "pass", 7, `No broken links among the ${site.linkChecks.length} we tested`, "Every sampled link answered without an error.");
      }
      if (unreachable.length > 0) {
        push("links", "unreachable", "info", 0, `${plural(unreachable.length, "link")} did not answer in time`, "These may be slow, block automated checks, or be down. Worth a manual click.", undefined, take(unreachable.map((u) => u.url)));
      }
    }
  }

  /* ---------- Images ---------- */

  if (page && page.images.length > 0) {
    const missingAlt = page.images.filter((i) => i.alt === null);
    if (missingAlt.length > 0) {
      push("images", "alt", missingAlt.length / page.images.length > 0.25 ? "fail" : "warn", 8, `${plural(missingAlt.length, "image")} of ${page.images.length} without alt text`, "Alt text is how search engines and screen readers understand images; it also helps images rank in image search.", "Describe each meaningful image in its alt; give decorative images alt=\"\".", take(missingAlt.map((i) => i.src || "(no src)")));
    } else {
      push("images", "alt", "pass", 8, `All ${plural(page.images.length, "image")} have alt attributes`, "Search engines and screen readers can tell what they show.");
    }
    const unsized = page.images.filter((i) => !i.sized);
    if (unsized.length > 0) {
      push("images", "dimensions", "warn", 4, `${plural(unsized.length, "image")} without width and height`, "Without dimensions the browser can't reserve space, so the layout jumps as images load (Cumulative Layout Shift).", "Set width and height attributes (CSS can still make them responsive).", take(unsized.map((i) => i.src || "(no src)")));
    } else {
      push("images", "dimensions", "pass", 4, "Every image has width and height", "The browser reserves their space before they load.");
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
    if (types.length === 0 && invalid.length === 0) {
      push("structured", "schema", "warn", 6, "No structured data", "Schema.org markup helps search engines understand who you are and what the page is, and is needed for rich results (breadcrumbs, products, articles, events).", "Add JSON-LD: Organization and WebSite on the homepage, plus the type that fits each page (Article, Product, Service, BreadcrumbList).");
    } else if (types.length > 0) {
      push("structured", "schema", "pass", 6, `Structured data found: ${types.join(", ")}`, "Search engines can read what the page describes.");
    }
    const gaps: string[] = [];
    for (const node of nodes) {
      for (const type of typesOf(node)) {
        const required = SCHEMA_REQUIREMENTS[type];
        if (!required) continue;
        const missing = required.filter((field) => !field.split("|").some((f) => node[f] !== undefined && node[f] !== null && node[f] !== ""));
        if (missing.length > 0) gaps.push(`${type}: missing ${missing.map((m) => m.replace(/\|/g, " or ")).join(", ")}`);
      }
    }
    if (gaps.length > 0) {
      push("structured", "schema-fields", "warn", 4, "Structured data is missing key properties", "Types without their required properties are not eligible for rich results.", "Add the missing properties; check with Google's Rich Results Test.", take(gaps));
    } else if (nodes.length > 0) {
      push("structured", "schema-fields", "pass", 4, "Structured data has its key properties", "Every recognised type carries the properties rich results need.");
    }
    if (types.some((t) => t === "FAQPage" || t === "HowTo")) {
      push("structured", "schema-deprecated", "info", 0, "FAQ or HowTo markup found", "Since 2023 Google shows FAQ rich results only for well-known government and health sites, and no longer shows HowTo results. The markup does no harm.");
    }
    if (url.pathname === "/" && !types.some((t) => t === "Organization" || t === "LocalBusiness" || t.endsWith("Business") || t === "Person")) {
      push("structured", "schema-org", "warn", 3, "The homepage doesn't describe the organisation", "Organization markup (name, logo, sameAs links to your profiles) helps Google show the right name, logo and knowledge panel.", "Add Organization JSON-LD with name, url, logo and sameAs.");
    }
  }

  /* ---------- Social ---------- */

  if (page) {
    const og = page.social;
    const missing = ["og:title", "og:description", "og:image", "og:url", "og:type"].filter((k) => !og[k]);
    if (missing.length === 0) push("social", "og", "pass", 5, "Open Graph tags are complete", "Shares on LinkedIn, Facebook, Slack and messaging apps show a proper title, description and image.");
    else push("social", "og", missing.includes("og:image") || missing.includes("og:title") ? "fail" : "warn", 5, `Open Graph tags missing: ${missing.join(", ")}`, "Without them, shared links show whatever the platform guesses, often no image.", "Add the missing og: tags to the head; use a 1200×630 image.", missing);
    if (og["og:image"] && !/^https?:\/\//i.test(og["og:image"])) {
      push("social", "og-image-url", "warn", 3, "og:image is not an absolute URL", "Most platforms ignore relative image URLs in Open Graph tags.", "Use the full https:// address of the image.", [og["og:image"]]);
    }
    if (!og["twitter:card"]) push("social", "twitter", "warn", 2, "No twitter:card tag", "X (Twitter) falls back to a small card, or none.", "Add <meta name=\"twitter:card\" content=\"summary_large_image\">.");
    else push("social", "twitter", "pass", 2, `twitter:card is ${og["twitter:card"]}`, "Shares on X get a proper card.");
  }

  return findings;
}

/** Performance findings from PageSpeed Insights. */
export function performanceFindings(perf: PerformanceReport): Finding[] {
  const findings: Finding[] = [];
  const score = perf.scores.performance;
  if (score !== null) {
    const severity: Severity = score >= 90 ? "pass" : score >= 50 ? "warn" : "fail";
    findings.push({
      id: "lighthouse",
      category: "performance",
      severity,
      weight: 6,
      title: `Mobile performance score: ${score}`,
      detail: "Lighthouse's lab score on a simulated mid-range phone on a slow 4G connection. 90 or more is good.",
      ...(severity !== "pass" ? { fix: "Start with the biggest opportunities listed under Performance." } : {}),
    });
  }
  if (perf.field) {
    const overall = perf.field.overall;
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
