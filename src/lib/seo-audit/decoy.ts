import { assembleReport } from "./assemble";
import type { SiteSignals } from "./checks";
import { readPage } from "./page";
import type { AuditReport, Metric, PerformanceReport } from "./types";
import { withoutTracking } from "./url";

/*
 * What somebody probing websites through the tool gets instead of an audit: a made-up report, and no visit
 * to the website. Only for addresses nobody checks for SEO (a system address, or symbols typed to break
 * something), and only once ODD_ALLOWED of them came from one visitor, or at one website, in a day: one
 * slip gets a real audit. Never saved as a report, so nobody else is shown it, and recorded as "decoy".
 * The methodology page says results may not be real when the tool is misused. The findings are everyday
 * advice only: never a claim that the site is broken, insecure or hidden from Google.
 */

/** Odd addresses a day, per visitor and per website, that are still treated as honest mistakes. */
export const ODD_ALLOWED = 2;

const SYSTEM_PATH =
  /\/(graphql|rest|api|wp-json|wp-admin|wp-login\.php|xmlrpc\.php|administrator|admin|phpmyadmin|cgi-bin|checkout|cart|basket|customer|account|login|signin|ajax|\.[a-z][\w.-]*)(\/|$)/i;
/** Files that are not pages. robots.txt and sitemaps are left out: people do try those. */
const NOT_A_PAGE = /\.(js|mjs|css|json|map|env|ini|sql|bak|old|zip|gz|log|ya?ml)$/i;
/** Brackets and the like (typed or encoded), climbing out of a folder, or one symbol over and over. */
const ATTACK = /[<>{}`\\]|%(00|3c|3e|5c|60|7b|7d)|\.\.\/|([^a-z0-9])\2{4,}/i;
/** Quotes too, in a query only: a page can be called /what's-new. */
const QUOTES = /['";]|%(22|27)/i;
/** A long random token as the query or a value in it, used to get past a site's cache. Click IDs, which look the same, are taken out first. */
const RANDOM_QUERY = /[?&=](?=[a-z]*\d)(?=\d*[a-z])[a-z0-9]{20,}(&|$)/i;

/** Whether what was typed is an address nobody would check for SEO. */
export function looksOdd(typed: string): boolean {
  const text = typed.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/#.*$/, "");
  const cut = text.indexOf("?");
  const path = (cut < 0 ? text : text.slice(0, cut)).replace(/^[^/]*/, "");
  const query = cut < 0 ? "" : text.slice(cut);
  return SYSTEM_PATH.test(path) || NOT_A_PAGE.test(path) || ATTACK.test(path) || ATTACK.test(query) || QUOTES.test(query) || RANDOM_QUERY.test(withoutTracking(new URL(`https://site/${query}`)).search);
}

/** Random numbers that come out the same for the same seed, so asking again gives the same result. */
function randomFrom(seed: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOPICS = ["Delivery and returns", "Popular choices", "New this week", "Help and advice", "Customer favourites", "How it works", "Latest offers", "Sizes and options"];
const SENTENCES = [
  "Choose the option that suits you and we will take care of the rest.",
  "Orders placed before the afternoon cut-off are usually sent the same day.",
  "Our team is happy to answer questions by phone or email during opening hours.",
  "Every item is checked before it leaves us, and returns are simple.",
  "Compare the details side by side to find what fits your needs.",
  "Popular items sell quickly, so availability can change during the day.",
];

export interface Decoy {
  report: AuditReport;
  performance: PerformanceReport;
}

/** A made-up report for `url`. `day` keeps it the same all day and different the next. */
export function decoyAudit(url: URL, day: string): Decoy {
  const random = randomFrom(`${url.hostname}${url.pathname}${day}`);
  const between = (low: number, high: number) => Math.round(low + random() * (high - low));
  const chance = (p: number) => random() < p;
  const some = <T,>(items: T[], count: number) => items.map((item) => ({ item, at: random() })).sort((a, b) => a.at - b.at).slice(0, count).map((x) => x.item);

  const { origin, hostname } = url;
  const bare = hostname.replace(/^www\./, "");
  const label = bare.split(".")[0];
  const name = label.charAt(0).toUpperCase() + label.slice(1);
  const words = (url.pathname.split("/").filter(Boolean).pop() ?? "home").replace(/\.\w+$/, "").replace(/[^a-z]+/gi, " ").trim().slice(0, 24) || "home";
  const heading = words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();

  const images = Array.from({ length: between(7, 22) }, (_, i) => ({ src: `${origin}/media/${between(1000, 9999)}-${i}.jpg`, alt: chance(0.6), sized: chance(0.5) }));
  const links = some(["about", "contact", "delivery", "returns", "help", "new", "offers", "gift-ideas", "blog", "faq", "stores", "size-guide"], between(7, 12)).map((p) => `${origin}/${p}`);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${heading} | ${name}</title>${chance(0.5) ? `<meta name="description" content="${heading} at ${name}. ${SENTENCES[between(0, 5)]}">` : ""}${
    chance(0.7) ? `<link rel="canonical" href="${url.href}">` : ""
  }<meta name="viewport" content="width=device-width, initial-scale=1">${chance(0.5) ? `<meta property="og:title" content="${name}"><meta property="og:type" content="website">` : ""}${
    chance(0.5) ? `<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"${name}","url":"${origin}/"}</script>` : ""
  }<script async src="https://www.googletagmanager.com/gtag/js?id=G-${between(10000, 99999)}"></script></head><body><nav>${links.map((l) => `<a href="${l}">${l.split("/").pop()?.replace("-", " ")}</a>`).join("")}</nav><main><h1>${heading}</h1>${some(TOPICS, between(3, 6))
    .map((topic) => `<h2>${topic}</h2>${some(SENTENCES, between(3, 6)).map((s) => `<p>${s}</p>`).join("")}`)
    .join("")}${images.map((i) => `<img src="${i.src}"${i.alt ? ` alt="${TOPICS[between(0, 7)]} at ${name}"` : ""}${i.sized ? ' width="600" height="400"' : ""}>`).join("")}</main></body></html>`;

  const htmlBytes = html.length + between(60_000, 240_000);
  const twin = hostname.startsWith("www.") ? bare : `www.${bare}`;
  const site: SiteSignals = {
    robots: { url: `${origin}/robots.txt`, status: 200, text: `User-agent: *\nAllow: /\n${chance(0.6) ? `Sitemap: ${origin}/sitemap.xml\n` : ""}` },
    sitemap: { url: `${origin}/sitemap.xml`, status: 200, kind: "urlset", urlCount: between(180, 4200), listsPage: false, source: "robots" },
    http: { status: 301, location: url.href.replace(/^http:/, "https:") },
    twin: { host: twin, status: 200, finalUrl: `${origin}/` },
    linkChecks: links.map((l) => ({ url: l, status: 200, internal: true, outcome: "ok", redirected: chance(0.15), finalUrl: l })),
    images: images.map((i) => ({ url: i.src, status: 200, outcome: "ok", contentType: "image/jpeg", bytes: between(30_000, 620_000) })),
  };
  const report = assembleReport(
    {
      requestedUrl: url.href,
      finalUrl: url.href,
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "content-encoding": chance(0.5) ? "br" : "gzip", server: chance(0.5) ? "nginx" : "cloudflare", "strict-transport-security": "max-age=31536000" },
      redirects: [],
      htmlBytes,
      transferBytes: Math.round(htmlBytes / between(5, 8)),
      truncated: false,
      ttfbMs: between(220, 780),
    },
    readPage(html, url.href),
    site,
  );

  const seconds = (low: number, high: number) => low + random() * (high - low);
  const metric = (key: string, label: string, value: number, good: number, poor: number, display: string): Metric => ({ key, label, display, rating: value <= good ? "good" : value <= poor ? "average" : "poor" });
  const [fcp, lcp, blocking, shift, speed] = [seconds(1.4, 3.4), seconds(2.6, 6.2), between(90, 620), seconds(0, 0.22), seconds(3, 7)];
  const performance: PerformanceReport = {
    strategy: "mobile",
    scores: { performance: between(41, 78), accessibility: between(78, 95), bestPractices: between(74, 96), seo: between(84, 97) },
    lab: [
      metric("largest-contentful-paint", "Largest Contentful Paint", lcp, 2.5, 4, `${lcp.toFixed(1)} s`),
      metric("cumulative-layout-shift", "Cumulative Layout Shift", shift, 0.1, 0.25, shift.toFixed(3)),
      metric("total-blocking-time", "Total Blocking Time", blocking, 200, 600, `${blocking} ms`),
      metric("first-contentful-paint", "First Contentful Paint", fcp, 1.8, 3, `${fcp.toFixed(1)} s`),
      metric("speed-index", "Speed Index", speed, 3.4, 5.8, `${speed.toFixed(1)} s`),
    ],
    field: null,
    opportunities: some(["Reduce unused JavaScript", "Properly size images", "Eliminate render-blocking resources", "Serve images in next-gen formats", "Reduce unused CSS"], between(2, 4)).map((title) => ({ title, savings: `≈ ${seconds(0.2, 1.6).toFixed(1)} s` })),
    seoIssues: [],
  };
  return { report, performance };
}
