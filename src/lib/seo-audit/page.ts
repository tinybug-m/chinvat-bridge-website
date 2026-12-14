import { parse, type HTMLElement } from "node-html-parser";

/*
 * Reads a page's HTML into the plain facts the checks need (src/lib/seo-audit/checks.ts). It reads the
 * HTML as served, before any JavaScript runs: what every crawler sees on its first pass. Pure, so
 * tests run it directly.
 */

export interface LinkInfo {
  href: string;
  /** Resolved absolute URL, or null for javascript:, mailto:, tel: and malformed hrefs. */
  url: string | null;
  text: string;
  rel: string;
  internal: boolean;
}

export interface ImageInfo {
  src: string;
  alt: string | null;
  /** Space is reserved before it loads: width and height attributes, or both set inline (next/image fill). */
  sized: boolean;
  lazy: boolean;
}

export interface ParsedPage {
  hasDoctype: boolean;
  lang: string | null;
  charset: string | null;
  viewport: string | null;
  titles: string[];
  descriptions: string[];
  canonicals: string[];
  robotsMeta: string[];
  metaRefresh: string | null;
  metaKeywords: boolean;
  hreflang: { lang: string; href: string }[];
  headings: { level: number; text: string }[];
  links: LinkInfo[];
  images: ImageInfo[];
  /** Property → content for og:* and twitter:* tags. */
  social: Record<string, string>;
  jsonLd: { raw: string; value: unknown; error: string | null }[];
  microdataTypes: string[];
  favicon: boolean;
  /** Script tags in <head> with a src and no async, defer or type=module. */
  blockingScripts: number;
  scripts: number;
  /** Tag names of elements carrying data-nosnippet (Google honours it on span, div and section only). */
  dataNosnippet: string[];
  /** http:// subresources on an https page. */
  insecureResources: string[];
  /** Absolute URLs of the scripts and stylesheets the page needs to render. */
  renderResources: string[];
  /** Template or placeholder text left in the page ("Lorem ipsum", "Just another WordPress site"). */
  placeholders: string[];
  /** Analytics and tag tools found in the HTML (Google Analytics 4, Tag Manager, Plausible…). */
  analytics: string[];
  /** UK phone numbers in the visible text, as written. */
  phones: string[];
  /** Links with a tel: href. */
  telLinks: number;
  /** A UK postcode in the visible text, when there is one. */
  postcode: string | null;
  /** Places in the UK addresses on the page: each postcode's post town first, then nearby place words. */
  places: string[];
  /** The latest year in a copyright notice (“© 2011”), when there is one. */
  copyrightYear: number | null;
  wordCount: number;
  textSample: string;
}

/** Text that only appears when a template or theme was never finished. */
const PLACEHOLDERS = [
  /lorem ipsum/i,
  /dolor sit amet/i,
  // The rest of the classic placeholder text, which demo themes use just as often as its first line.
  /sed ut perspiciatis/i,
  /consectetur adipiscing elit/i,
  /ut enim ad minim veniam/i,
  /duis aute irure dolor/i,
  /excepteur sint occaecat/i,
  /nemo enim ipsam voluptatem/i,
  /at vero eos et accusamus/i,
  /neque porro quisquam/i,
  /just another wordpress site/i,
  /welcome to wordpress\. this is your first post/i,
  /this is an example page\./i,
  /\byour (company|business) name here\b/i,
  /\binsert (text|content) here\b/i,
];

/** Analytics and tag managers, by a signature in the HTML as served. */
const ANALYTICS: { name: string; test: RegExp }[] = [
  { name: "Google Tag Manager", test: /googletagmanager\.com\/gtm\.js|\bGTM-[A-Z0-9]{4,}\b/ },
  { name: "Google Analytics 4", test: /googletagmanager\.com\/gtag\/js\?id=G-|gtag\(\s*['"]config['"]\s*,\s*['"]G-/ },
  { name: "Universal Analytics", test: /google-analytics\.com\/(analytics|ga)\.js|['"]UA-\d{4,}-\d+['"]|_gaq\.push/ },
  { name: "Plausible", test: /plausible\.io\/js\// },
  { name: "Fathom", test: /cdn\.usefathom\.com/ },
  { name: "Matomo", test: /matomo\.js|piwik\.js|_paq\.push/ },
  { name: "Microsoft Clarity", test: /clarity\.ms\/tag/ },
  { name: "Hotjar", test: /static\.hotjar\.com|hotjar\.com\/c\/hotjar/ },
  { name: "Meta Pixel", test: /connect\.facebook\.net\/[^"']*\/fbevents\.js|fbq\(\s*['"]init/ },
  { name: "Cloudflare Web Analytics", test: /static\.cloudflareinsights\.com\/beacon/ },
  { name: "Vercel Analytics", test: /\/_vercel\/insights\/script\.js|@vercel\/analytics/ },
  { name: "Umami", test: /umami[^"']*\/script\.js|data-website-id=/ },
  { name: "Simple Analytics", test: /scripts\.simpleanalyticscdn\.com/ },
  { name: "Adobe Analytics", test: /assets\.adobedtm\.com|s_code\.js/ },
  { name: "HubSpot", test: /js\.hs-scripts\.com|js\.hs-analytics\.net/ },
];

/** Words in an address that aren't place names. */
const NOT_PLACES = new Set(
  "road street lane avenue way drive close place square court park estate industrial business centre center house mill unit units suite floor building buildings office offices trading the and of at our us find address registered head contact tel telephone phone email call opening hours monday tuesday wednesday thursday friday saturday sunday united kingdom england scotland wales northern ireland ltd limited llp plc company number vat copyright rights reserved privacy policy terms".split(" "),
);

/** The post town of each UK postcode area (LS → Leeds), Royal Mail's list. */
const POST_TOWNS: Record<string, string> = { AB: "Aberdeen", AL: "St Albans", B: "Birmingham", BA: "Bath", BB: "Blackburn", BD: "Bradford", BH: "Bournemouth", BL: "Bolton", BN: "Brighton", BR: "Bromley", BS: "Bristol", BT: "Belfast", CA: "Carlisle", CB: "Cambridge", CF: "Cardiff", CH: "Chester", CM: "Chelmsford", CO: "Colchester", CR: "Croydon", CT: "Canterbury", CV: "Coventry", CW: "Crewe", DA: "Dartford", DD: "Dundee", DE: "Derby", DG: "Dumfries", DH: "Durham", DL: "Darlington", DN: "Doncaster", DT: "Dorchester", DY: "Dudley", E: "London", EC: "London", EH: "Edinburgh", EN: "Enfield", EX: "Exeter", FK: "Falkirk", FY: "Blackpool", G: "Glasgow", GL: "Gloucester", GU: "Guildford", HA: "Harrow", HD: "Huddersfield", HG: "Harrogate", HP: "Hemel Hempstead", HR: "Hereford", HS: "Stornoway", HU: "Hull", HX: "Halifax", IG: "Ilford", IP: "Ipswich", IV: "Inverness", KA: "Kilmarnock", KT: "Kingston upon Thames", KW: "Kirkwall", KY: "Kirkcaldy", L: "Liverpool", LA: "Lancaster", LD: "Llandrindod Wells", LE: "Leicester", LL: "Llandudno", LN: "Lincoln", LS: "Leeds", LU: "Luton", M: "Manchester", ME: "Rochester", MK: "Milton Keynes", ML: "Motherwell", N: "London", NE: "Newcastle", NG: "Nottingham", NN: "Northampton", NP: "Newport", NR: "Norwich", NW: "London", OL: "Oldham", OX: "Oxford", PA: "Paisley", PE: "Peterborough", PH: "Perth", PL: "Plymouth", PO: "Portsmouth", PR: "Preston", RG: "Reading", RH: "Redhill", RM: "Romford", S: "Sheffield", SA: "Swansea", SE: "London", SG: "Stevenage", SK: "Stockport", SL: "Slough", SM: "Sutton", SN: "Swindon", SO: "Southampton", SP: "Salisbury", SR: "Sunderland", SS: "Southend", ST: "Stoke-on-Trent", SW: "London", SY: "Shrewsbury", TA: "Taunton", TD: "Galashiels", TF: "Telford", TN: "Tonbridge", TQ: "Torquay", TR: "Truro", TS: "Middlesbrough", TW: "Twickenham", UB: "Southall", W: "London", WA: "Warrington", WC: "London", WD: "Watford", WF: "Wakefield", WN: "Wigan", WR: "Worcester", WS: "Walsall", WV: "Wolverhampton", YO: "York", ZE: "Lerwick" };

/**
 * Where each UK address on the page is: the post town of its postcode area first (reliable), then the
 * place words written just before the postcode ("Chorlton", "Coppull"), which may name the locality.
 */
function addressPlaces(text: string): string[] {
  const places = new Set<string>();
  for (const m of text.matchAll(/\b([A-Z]{1,2})\d[A-Z\d]? ?\d[ABD-HJLNP-UW-Z]{2}\b/g)) {
    const town = POST_TOWNS[m[1]];
    if (!town) continue;
    places.add(town);
    const before = text.slice(Math.max(0, (m.index ?? 0) - 60), m.index);
    for (const w of before.matchAll(/\b[A-Z][a-z]{2,}\b/g)) if (!NOT_PLACES.has(w[0].toLowerCase())) places.add(w[0]);
    if (places.size >= 8) break;
  }
  return [...places];
}

/** UK phone numbers: +44 or a leading 0, then 9–10 more digits, spaced or not. */
function ukPhones(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/(?:\+44\s?\(?0?\)?|\(?\b0)[\d\s()-]{8,14}\d/g)) {
    const digits = m[0].replace(/\D/g, "");
    const national = digits.startsWith("44") ? digits.slice(2).replace(/^0/, "") : digits.replace(/^0/, "");
    if (national.length >= 9 && national.length <= 10 && /^[1-37]/.test(national)) found.add(m[0].trim());
  }
  return [...found].slice(0, 5);
}

const clean = (text: string) => text.replace(/\s+/g, " ").trim();

function resolve(href: string, base: URL): URL | null {
  try {
    return new URL(href, base);
  } catch {
    return null;
  }
}

/** Same site, counting www. and the bare domain as one. */
export function sameSite(a: URL, b: URL): boolean {
  const host = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, "");
  return host(a) === host(b);
}

function meta(root: HTMLElement, attr: "name" | "property" | "http-equiv", value: string): string[] {
  return root
    .querySelectorAll(`meta[${attr}]`)
    .filter((m) => (m.getAttribute(attr) ?? "").toLowerCase() === value)
    .map((m) => clean(m.getAttribute("content") ?? ""));
}

export function readPage(html: string, pageUrl: string): ParsedPage {
  const base = new URL(pageUrl);
  const root = parse(html, { comment: false, blockTextElements: { script: true, style: true, noscript: true, pre: true } });
  const head = root.querySelector("head") ?? root;
  const baseHref = head.querySelector("base[href]")?.getAttribute("href");
  const linkBase = (baseHref && resolve(baseHref, base)) || base;

  const rels = (el: HTMLElement) => (el.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
  const linkTags = root.querySelectorAll("link[rel]");

  const social: Record<string, string> = {};
  for (const m of root.querySelectorAll("meta")) {
    const key = (m.getAttribute("property") ?? m.getAttribute("name") ?? "").toLowerCase();
    if ((key.startsWith("og:") || key.startsWith("twitter:")) && !(key in social)) social[key] = clean(m.getAttribute("content") ?? "");
  }

  const jsonLd = root
    .querySelectorAll("script")
    .filter((s) => (s.getAttribute("type") ?? "").toLowerCase().trim() === "application/ld+json")
    .map((s) => {
      const raw = s.text.trim();
      try {
        return { raw, value: JSON.parse(raw) as unknown, error: null };
      } catch (error) {
        return { raw, value: null, error: error instanceof Error ? error.message : "Invalid JSON" };
      }
    });

  const links: LinkInfo[] = root.querySelectorAll("a[href]").map((a) => {
    const href = (a.getAttribute("href") ?? "").trim();
    const resolved = /^(javascript|mailto|tel|sms|data):/i.test(href) ? null : resolve(href, linkBase);
    const web = resolved && (resolved.protocol === "http:" || resolved.protocol === "https:") ? resolved : null;
    const imageAlt = a
      .querySelectorAll("img")
      .map((img) => img.getAttribute("alt") ?? "")
      .join(" ");
    const text = clean(a.text) || clean(a.getAttribute("aria-label") ?? "") || clean(a.getAttribute("title") ?? "") || clean(imageAlt);
    if (web) web.hash = "";
    return { href, url: web?.href ?? null, text, rel: (a.getAttribute("rel") ?? "").toLowerCase(), internal: web ? sameSite(web, base) : false };
  });

  const images: ImageInfo[] = root.querySelectorAll("img").map((img) => ({
    src: img.getAttribute("src") ?? img.getAttribute("data-src") ?? "",
    alt: img.hasAttribute("alt") ? clean(img.getAttribute("alt") ?? "") : null,
    sized: (img.hasAttribute("width") && img.hasAttribute("height")) || (/(^|;)\s*width\s*:/i.test(img.getAttribute("style") ?? "") && /(^|;)\s*height\s*:/i.test(img.getAttribute("style") ?? "")),
    // Native lazy loading, or a script's (data-src, data-lazy-src, a "lazyload" class).
    lazy: (img.getAttribute("loading") ?? "").toLowerCase() === "lazy" || img.hasAttribute("data-src") || img.hasAttribute("data-lazy-src") || /\blazy(load|loaded)?\b/i.test(img.getAttribute("class") ?? ""),
  }));

  const insecureResources: string[] = [];
  if (base.protocol === "https:") {
    for (const el of root.querySelectorAll("img[src], script[src], iframe[src], video[src], audio[src], source[src], link[href]")) {
      const tag = el.tagName.toLowerCase();
      if (tag === "link" && !rels(el).some((r) => r === "stylesheet" || r === "preload" || r === "icon")) continue;
      const value = el.getAttribute(tag === "link" ? "href" : "src") ?? "";
      if (/^http:\/\//i.test(value.trim())) insecureResources.push(value.trim());
    }
  }

  const renderResources = [
    ...root.querySelectorAll("script[src]").map((el) => el.getAttribute("src") ?? ""),
    ...linkTags.filter((l) => rels(l).includes("stylesheet")).map((l) => l.getAttribute("href") ?? ""),
  ]
    .map((value) => resolve(value.trim(), linkBase))
    .filter((u): u is URL => Boolean(u && (u.protocol === "http:" || u.protocol === "https:")))
    .map((u) => u.href);

  const scripts = root.querySelectorAll("script");
  const blockingScripts = head.querySelectorAll("script[src]").filter((s) => {
    const type = (s.getAttribute("type") ?? "").toLowerCase();
    return !s.hasAttribute("async") && !s.hasAttribute("defer") && type !== "module";
  }).length;

  const headings = root
    .querySelectorAll("h1, h2, h3, h4, h5, h6")
    .map((h) => ({ level: Number(h.tagName[1]), text: clean(h.text) }));

  const dataNosnippet = root.querySelectorAll("[data-nosnippet]").map((el) => el.tagName.toLowerCase());

  // Visible text: drop what never renders as words.
  const body = root.querySelector("body") ?? root;
  for (const el of body.querySelectorAll("script, style, noscript, template, svg, iframe")) el.remove();
  const text = clean(body.text);
  const wordCount = text.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const placeholders = PLACEHOLDERS.filter((re) => re.test(text)).map((re) => re.exec(text)?.[0] ?? "");
  const postcode = /\b([A-Z]{1,2}\d[A-Z\d]? ?\d[ABD-HJLNP-UW-Z]{2})\b/.exec(text)?.[1] ?? null;
  const years = [...text.matchAll(/(?:©|\(c\)|copyright)\s*(?:[^\d]{0,40}?)((?:19|20)\d{2})(?:\s*[-–—]\s*((?:19|20)\d{2}))?/gi)].flatMap((m) => [Number(m[1]), ...(m[2] ? [Number(m[2])] : [])]);

  const charsetTag = root.querySelector("meta[charset]")?.getAttribute("charset") ?? /charset=([\w-]+)/i.exec(meta(root, "http-equiv", "content-type")[0] ?? "")?.[1] ?? null;

  return {
    hasDoctype: /^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype\s+html/i.test(html.replace(/^﻿/, "")),
    lang: root.querySelector("html")?.getAttribute("lang")?.trim() || null,
    charset: charsetTag,
    viewport: meta(root, "name", "viewport")[0] ?? null,
    titles: root.querySelectorAll("title").filter((t) => !t.closest("svg")).map((t) => clean(t.text)),
    descriptions: meta(root, "name", "description"),
    canonicals: linkTags.filter((l) => rels(l).includes("canonical")).map((l) => (l.getAttribute("href") ?? "").trim()),
    robotsMeta: [...meta(root, "name", "robots"), ...meta(root, "name", "googlebot")],
    metaRefresh: meta(root, "http-equiv", "refresh")[0] ?? null,
    metaKeywords: meta(root, "name", "keywords").length > 0,
    hreflang: linkTags
      .filter((l) => rels(l).includes("alternate") && l.hasAttribute("hreflang"))
      .map((l) => ({ lang: (l.getAttribute("hreflang") ?? "").trim(), href: (l.getAttribute("href") ?? "").trim() })),
    headings,
    links,
    images,
    social,
    jsonLd,
    microdataTypes: [...new Set(root.querySelectorAll("[itemscope][itemtype]").map((el) => (el.getAttribute("itemtype") ?? "").split("/").pop() ?? ""))].filter(Boolean),
    favicon: linkTags.some((l) => rels(l).some((r) => r === "icon" || r === "apple-touch-icon")),
    blockingScripts,
    scripts: scripts.length,
    dataNosnippet,
    insecureResources,
    renderResources: [...new Set(renderResources)],
    placeholders,
    analytics: ANALYTICS.filter((a) => a.test.test(html)).map((a) => a.name),
    phones: ukPhones(text),
    telLinks: links.filter((l) => /^tel:/i.test(l.href)).length,
    postcode,
    places: addressPlaces(text),
    copyrightYear: years.length > 0 ? Math.max(...years) : null,
    wordCount,
    textSample: text.slice(0, 400),
  };
}
