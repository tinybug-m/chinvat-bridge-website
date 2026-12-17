import type { CategoryKey } from "./types";

/*
 * What the methodology page (/tools/seo-audit/methodology) says about each check: what it looks at,
 * how it is judged, and where the rule comes from. Every finding id the engine can produce
 * (lib/seo-audit/checks.ts) has an entry, and tests/unit/seo-audit.test.mjs fails when one is missing,
 * so a report's "How we check this" link always lands on a real section. Plain data, so the page
 * renders it on the server and the report ships none of it.
 */

export interface MethodCheck {
  /** The finding ids this entry documents; the first is the anchor, the others get their own anchors too. */
  ids: string[];
  name: string;
  /** What is checked and how each outcome is judged. */
  judged: string;
  source?: { label: string; href: string };
}

export interface MethodSection {
  key: CategoryKey;
  title: string;
  intro: string;
  checks: MethodCheck[];
}

const GOOGLE = "https://developers.google.com/search/docs";

export const METHOD_UPDATED = "2026-12-17";

export const METHOD_SECTIONS: MethodSection[] = [
  {
    key: "indexing",
    title: "Crawling and indexing",
    intro: "Whether search engines can fetch the page and are allowed to index it. The heaviest category: nothing else matters if the page can't be indexed.",
    checks: [
      {
        ids: ["blocked"],
        name: "Bot protection",
        judged:
          "When Cloudflare, Vercel, AWS WAF, DataDome, Imperva, Sucuri, HUMAN or Akamai answers with a challenge or block page (recognised by their headers or page text), or the server answers 403 or 429, we don't read the response as the page. Nor do we open a page whose robots.txt disallows our checker (ChinvatBridgeSEOAudit, else the rules for every crawler). Checks that need the page are skipped; the site-wide checks and Google's speed data still run and give a partial score, which can't rate “Good” (no score at all without speed data). Protection services verify search crawlers by IP address and usually let them through, so this is reported as not checked, never as a failure.",
        source: { label: "Google: URL Inspection tool", href: "https://support.google.com/webmasters/answer/9012289" },
      },
      {
        ids: ["status"],
        name: "HTTP status",
        judged: "A critical problem when the page answers 4xx or 5xx (such pages are dropped from results) or 204 (no content to index), so the overall score is capped at 40. After a 5xx we ask a second time first. A 403, a 429, or a 503 that says when to come back isn't judged here: it may be aimed at our checker alone (see Bot protection).",
        source: { label: "Google: HTTP status codes and network errors", href: `${GOOGLE}/crawling-indexing/http-network-errors` },
      },
      {
        ids: ["redirects", "redirect-type"],
        name: "Redirects",
        judged: "One redirect passes. A chain of two or more is a recommendation (each hop costs a round trip). A 302 or 307 on the way is a recommendation to use 301 or 308 for permanent moves.",
        source: { label: "Google: redirects and Google Search", href: `${GOOGLE}/crawling-indexing/301-redirects` },
      },
      {
        ids: ["content-type"],
        name: "HTML page",
        judged: "When the address returns something other than HTML there is no page to judge, so the report gives no score. It isn't called a failure: Google indexes PDFs and some other files.",
      },
      {
        ids: ["noindex", "noindex-rendered", "nofollow"],
        name: "Robots meta tag and X-Robots-Tag",
        judged:
          "noindex in a robots or googlebot meta tag, or in an X-Robots-Tag header for all crawlers or Googlebot, is a critical problem (the page can't appear in results). In a header, a crawler's name covers every directive after it on that line, so “bingbot: nofollow, noindex” doesn't touch Google. We read the page as served, then use Google's PageSpeed test to look again once scripts have run: a noindex tag in the rendered page is a critical problem too. Anything else that test reports and we can't see ourselves (a header or rule sent only to it, or a different final address) is reported as not checked, and a test that didn't finish says nothing. nofollow is a recommendation to check it is deliberate.",
        source: { label: "Google: robots meta tag specifications", href: `${GOOGLE}/crawling-indexing/robots-meta-tag` },
      },
      {
        ids: ["unavailable-after"],
        name: "Expiry date (unavailable_after)",
        judged:
          "In the same tags and header. A date that has passed is a critical problem: Google stops showing the page after it. A date still to come is a note. We read the formats Google names (ISO 8601, RFC 822, RFC 850); a date we can't read, or one so recent that it depends on a missing time or time zone, is a recommendation, never a confirmed failure. Google ignores the directive when its date isn't valid.",
        source: { label: "Google: robots meta tag specifications", href: `${GOOGLE}/crawling-indexing/robots-meta-tag` },
      },
      {
        ids: ["robots", "robots-bing"],
        name: "robots.txt",
        judged:
          "Read as Google reads it (RFC 9309): the most specific user-agent group applies and the longest matching rule decides, Allow winning a tie. Blocking Googlebot from the page is a critical problem. A robots.txt that answers 5xx is a problem but not a critical one: Google stops crawling at first, then goes by the last copy it read, and one answer can't tell us how long the fault has lasted. A 4xx (other than 429) means no robots.txt, which Google treats as allowing everything. A challenge, refusal, rate limit or timeout is reported as not checked. Blocking Bingbot is a recommendation.",
        source: { label: "Google: how Google interprets robots.txt", href: `${GOOGLE}/crawling-indexing/robots/robots_txt` },
      },
      {
        ids: ["robots-resources"],
        name: "Scripts and stylesheets Google needs",
        judged: "When robots.txt lets Googlebot crawl the page, we test the page's own scripts and stylesheets against the same rules, leaving out platform paths that don't change what the page shows (Cloudflare's /cdn-cgi/, shop checkout and cart scripts, /wp-admin/). Blocking any of the rest is a problem: Google renders pages like a browser and may see a broken page without them.",
        source: { label: "Google: JavaScript SEO basics", href: `${GOOGLE}/crawling-indexing/javascript/javascript-seo-basics` },
      },
      {
        ids: ["sitemap", "sitemap-robots", "sitemap-page"],
        name: "XML sitemap",
        judged:
          "We read the sitemaps robots.txt declares (else /sitemap.xml). A sitemap that isn't valid XML is a problem; none at all is a recommendation (Google says small, well-linked sites may not need one); one robots.txt doesn't declare is a recommendation. Whether it lists this page, with or without tracking parameters and a trailing slash, is a note.",
        source: { label: "Google: sitemaps overview", href: `${GOOGLE}/crawling-indexing/sitemaps/overview` },
      },
      {
        ids: ["sitemap-health", "sitemap-conflict"],
        name: "Sitemap URLs",
        judged:
          "We test up to 10 URLs spread through the sitemap (through its first child sitemap when it is an index). Any that is missing (404 or 410) is a problem; any that redirects is a recommendation; refusals and timeouts are left out. A sitemap that lists this page while the page says noindex or names another canonical is a recommendation.",
        source: { label: "Google: build and submit a sitemap", href: `${GOOGLE}/crawling-indexing/sitemaps/build-sitemap` },
      },
      {
        ids: ["canonical", "canonical-https"],
        name: "Canonical URL",
        judged:
          "From the link tag or the Link header. Conflicting canonicals are a problem (Google ignores them all). None, one pointing elsewhere, or one differing only by protocol, www or a trailing slash, is a recommendation. One pointing elsewhere is often deliberate, and Google treats it as a strong hint rather than an order, so it never caps the score; because Google may show the other page instead, the report doesn't call the page “Good” either. Tracking parameters (utm_*, gclid, fbclid, msclkid and similar) are ignored: a canonical that drops them is correct. Other query parameters count, because they may choose a different page.",
        source: { label: "Google: consolidate duplicate URLs", href: `${GOOGLE}/crawling-indexing/consolidate-duplicate-urls` },
      },
      {
        ids: ["canonical-target"],
        name: "Where the canonical points",
        judged: "When the canonical names another URL (other than by dropping tracking parameters), we fetch it. Missing (404 or 410) or marked noindex is a problem; a redirect is a recommendation; a refusal or timeout is reported as not checked.",
        source: { label: "Google: consolidate duplicate URLs", href: `${GOOGLE}/crawling-indexing/consolidate-duplicate-urls` },
      },
      {
        ids: ["url-variants"],
        name: "The same page at other addresses",
        judged: "We request the index files the page links to for its own folder (such as /index.html beside /) and, for inner pages, the address with or without its trailing slash. One that answers 200 without redirecting here or naming this page as canonical is a recommendation; refusals are left out.",
        source: { label: "Google: consolidate duplicate URLs", href: `${GOOGLE}/crawling-indexing/consolidate-duplicate-urls` },
      },
      {
        ids: ["hreflang"],
        name: "hreflang",
        judged: "When present: invalid codes or no entry for the page itself are recommendations; no x-default is a note.",
        source: { label: "Google: localized versions of your pages", href: `${GOOGLE}/specialty/international/localized-versions` },
      },
      {
        ids: ["soft-404"],
        name: "Soft 404",
        judged: "When a page answering 200 has a title or main heading saying it wasn't found (404, “page not found”) and under 400 words. The wording alone is a recommendation that never moves the score, since an article about 404 errors can trip it; the report withholds “Good” until it is cleared up. It is a critical problem only with proof: a made-up address on the site gets the same title and “not found” heading, and the site's other pages we read don't.",
        source: { label: "Google: soft 404 errors", href: `${GOOGLE}/crawling-indexing/http-network-errors#soft-404-errors` },
      },
      {
        ids: ["missing-pages"],
        name: "Missing pages answer 404",
        judged: "We request a made-up address on the site. A 404 or 410 passes. A 200, directly or after a redirect (often to the homepage), is a recommendation: Google treats such pages as soft 404s. Bot protection answering is left out, since it says nothing about the site's own 404s.",
        source: { label: "Google: soft 404 errors", href: `${GOOGLE}/crawling-indexing/http-network-errors#soft-404-errors` },
      },
    ],
  },
  {
    key: "access",
    title: "Search engines and AI assistants",
    intro:
      "What robots.txt and the page's snippet rules let search engines and AI assistants do. Reported, never scored: there is no defensible single number for AI visibility, and permission in robots.txt is not proof of access, because firewalls can still turn crawlers away and only the crawler itself can see that.",
    checks: [
      {
        ids: ["ai-crawlers", "ai-user-fetchers", "ai-training"],
        name: "AI crawlers in robots.txt",
        judged:
          "For each crawler in the table below, the robots.txt rule that applies to this page. Blocking an AI search crawler is a recommendation to check it is deliberate. Blocking a user-triggered fetcher or a training crawler is a note: opting out of training is a legitimate choice and doesn't remove a site from search.",
      },
      {
        ids: ["nosnippet", "max-snippet", "snippets"],
        name: "nosnippet and max-snippet",
        judged:
          "From the robots and googlebot meta tags and the X-Robots-Tag header. nosnippet (or max-snippet:0) is a recommendation to check it is deliberate: Google shows no text snippet and doesn't use the content as direct input for AI Overviews or AI Mode, and Apple doesn't use it as context for AI answers. A max-snippet limit is a note, or a recommendation under 50 characters. Other AI assistants set their own rules.",
        source: { label: "Google: robots meta tag specifications", href: `${GOOGLE}/crawling-indexing/robots-meta-tag` },
      },
      {
        ids: ["data-nosnippet", "data-nosnippet-invalid"],
        name: "data-nosnippet",
        judged: "A note when parts of the page are kept out of snippets. A recommendation when the attribute sits on an element other than span, div or section, where Google ignores it.",
        source: { label: "Google: data-nosnippet", href: `${GOOGLE}/crawling-indexing/robots-meta-tag#data-nosnippet-attr` },
      },
    ],
  },
  {
    key: "content",
    title: "On-page content",
    intro: "What the page says about itself in its HTML. Google sets no length for titles or descriptions and ranks no word count, so lengths and counts are notes, never deductions.",
    checks: [
      {
        ids: ["title", "title-multiple"],
        name: "Title",
        judged: "No title is a problem. A placeholder title (Home, Untitled, Index, a framework's default such as “React App”), alone or before the brand (“Home | Acme”), is a recommendation. More than one title tag is a recommendation.",
        source: { label: "Google: title links", href: `${GOOGLE}/appearance/title-link` },
      },
      {
        ids: ["title-stuffing"],
        name: "Repeated words in the title",
        judged: "A recommendation when one word (of three letters or more, common words aside) appears three or more times in the title.",
        source: { label: "Google: spam policies (keyword stuffing)", href: `${GOOGLE}/essentials/spam-policies#keyword-stuffing` },
      },
      {
        ids: ["titles-unique", "descriptions-unique", "sampled-basics"],
        name: "Across the site",
        judged:
          "We read up to 8 of the internal pages the page links to (indexable ones that name themselves as canonical) and compare them with it, when there are at least three pages to compare. A title shared by half or more of them is a problem, since a template is setting it; fewer shared titles are a recommendation. Shared meta descriptions, and linked pages without a title, description or H1, are recommendations.",
        source: { label: "Google: title links", href: `${GOOGLE}/appearance/title-link` },
      },
      {
        ids: ["title-length"],
        name: "Title length",
        judged: "A note when the title is likely to be cut off (about 600 pixels in Google's 20px Arial on desktop, measured per character) or shorter than 30 characters. Not scored.",
      },
      {
        ids: ["description", "description-multiple", "description-duplicate", "description-length"],
        name: "Meta description",
        judged: "None is a recommendation (Google writes a snippet from the page instead). More than one is a recommendation. Length (snippets are usually cut near 160 characters) and repeating the title are notes.",
        source: { label: "Google: control your snippets", href: `${GOOGLE}/appearance/snippet` },
      },
      {
        ids: ["h1", "heading-order"],
        name: "Headings",
        judged: "No H1, or an empty one, is a recommendation. Several H1s pass. Skipped heading levels are a note for screen reader users; search engines don't need a perfect outline.",
        source: { label: "Google: SEO starter guide", href: `${GOOGLE}/fundamentals/seo-starter-guide` },
      },
      {
        ids: ["title-h1"],
        name: "Title and main heading",
        judged: "A note when the title and the first non-empty H1 share no words (common words aside). Google draws on the main heading when it rewrites titles.",
        source: { label: "Google: title links", href: `${GOOGLE}/appearance/title-link` },
      },
      {
        ids: ["local-title"],
        name: "Says where you are",
        judged: "On a homepage that shows a UK address: a recommendation, not scored, when neither the title nor the H1 names the place. The place comes from the postcode area's post town (LS is Leeds) and the words just before the postcode; a well-known UK city, or wording such as “in Chorley”, also counts. Not scored because some businesses serve the whole country.",
        source: { label: "Google: how to improve your local ranking", href: "https://support.google.com/business/answer/7091" },
      },
      {
        ids: ["words"],
        name: "Text in the HTML",
        judged: "The number of words in the HTML as served. Under 100 is a recommendation and keeps the score below “Good”: there is almost nothing to understand the page from. From 100 up it is a note, because Google ranks no word count. Very little text also points to the JavaScript rendering check under Technical.",
      },
      {
        ids: ["placeholder-text"],
        name: "Placeholder text",
        judged: "A problem when the page's text still contains template copy: “Lorem ipsum” or the rest of that classic filler (“Sed ut perspiciatis…”, “consectetur adipiscing elit”), WordPress's default tagline, first post or sample page, or “your company name here”.",
      },
      {
        ids: ["copyright-year"],
        name: "Copyright year",
        judged: "A note when the latest year in a copyright notice is three or more years ago. It doesn't affect ranking; visitors read it as a sign the site isn't maintained.",
      },
      {
        ids: ["lang", "keywords"],
        name: "Language and meta keywords",
        judged: "No lang attribute on <html>, or an invalid code, is a recommendation. A meta keywords tag is a note: Google ignores it.",
        source: { label: "W3C: declaring language in HTML", href: "https://www.w3.org/International/questions/qa-html-language-declarations" },
      },
    ],
  },
  {
    key: "technical",
    title: "Technical",
    intro: "How the page is served. When bot protection answered, checks of the response's own headers and timing are skipped: they would describe the challenge.",
    checks: [
      {
        ids: ["https", "http-redirect", "www"],
        name: "HTTPS and one version of the domain",
        judged: "Not served over HTTPS, or http:// served without a redirect, is a problem. A temporary http-to-https redirect, or www and the bare domain both serving the site, is a recommendation.",
        source: { label: "Google: page experience", href: `${GOOGLE}/appearance/page-experience` },
      },
      { ids: ["hsts"], name: "HSTS", judged: "A note: security, not search, so not scored." },
      {
        ids: ["ttfb"],
        name: "Server response time",
        judged: "Time to first byte, measured once from the moment the connection is ready (DNS, TCP and TLS left out, since they measure the distance to our server rather than the site): under 0.8 s passes, under 1.8 s is a recommendation, slower is a problem. A CDN cache hit passes.",
        source: { label: "web.dev: time to first byte", href: "https://web.dev/articles/ttfb" },
      },
      { ids: ["compression", "html-size"], name: "Compression and HTML size", judged: "HTML over 1.4 KB sent uncompressed, or HTML over 1 MB, is a recommendation." },
      {
        ids: ["viewport"],
        name: "Mobile viewport",
        judged: "No viewport meta tag is a problem (Google indexes the mobile version). A viewport that blocks zooming is a recommendation (WCAG 1.4.4).",
        source: { label: "Google: mobile-first indexing", href: `${GOOGLE}/crawling-indexing/mobile/mobile-sites-mobile-first-indexing` },
      },
      { ids: ["doctype", "charset", "meta-refresh", "blocking-scripts"], name: "Document basics", judged: "No doctype, no character encoding, a meta refresh, or more than two render-blocking scripts in the head: each a recommendation." },
      {
        ids: ["favicon"],
        name: "Favicon",
        judged: "None declared is a recommendation: Google shows it beside results.",
        source: { label: "Google: favicons in search results", href: `${GOOGLE}/appearance/favicon-in-search` },
      },
      {
        ids: ["mixed-content"],
        name: "Mixed content",
        judged: "Resources loaded over http:// on an https page are a problem: browsers block or flag them.",
        source: { label: "web.dev: mixed content", href: "https://web.dev/articles/what-is-mixed-content" },
      },
      {
        ids: ["certificate"],
        name: "HTTPS certificate expiry",
        judged: "Read from the connection. Expired or under 7 days left is a problem; under 14 days is a recommendation (automatic renewal normally runs about 30 days ahead, so this close usually means it is failing). Otherwise it passes without counting.",
      },
      {
        ids: ["rendering"],
        name: "JavaScript-only content",
        judged: "A recommendation when the HTML as served has under 80 words and three or more scripts: the content probably appears only after JavaScript runs, which Google handles later and many other crawlers and AI assistants don't handle at all.",
        source: { label: "Google: JavaScript SEO basics", href: `${GOOGLE}/crawling-indexing/javascript/javascript-seo-basics` },
      },
      {
        ids: ["url"],
        name: "Readable URL",
        judged: "A note for uppercase letters, underscores or more than 115 characters in the address. Not scored: it isn't a ranking problem, and an established URL isn't worth changing for it.",
        source: { label: "Google: URL structure", href: `${GOOGLE}/crawling-indexing/url-structure` },
      },
      {
        ids: ["lighthouse-seo"],
        name: "Lighthouse SEO checks",
        judged: "From the same PageSpeed run: Lighthouse's SEO checks on the rendered page, listed by name when they fail. Under 50 is a problem; under 90, or any failed check, is a recommendation. Failed checks that repeat a finding of ours (a missing title, description or alt text, noindex) are left out, so one fault isn't counted twice.",
      },
      {
        ids: ["analytics"],
        name: "Analytics",
        judged: "Recognises Google Analytics 4, Tag Manager, Plausible, Fathom, Matomo, Clarity, Cloudflare and Vercel Analytics and others in the HTML as served. None, or only Universal Analytics (switched off by Google in 2023 and 2024), is a recommendation, not scored: measuring doesn't change rankings, but without it nobody can see whether SEO is working. Tags a consent tool adds later aren't visible.",
      },
    ],
  },
  {
    key: "performance",
    title: "Performance",
    intro: "From Google PageSpeed Insights (Lighthouse) on a simulated phone. A quarter of the overall score; a slow site (poor Core Web Vitals or a Lighthouse score under 50) caps the overall score at 70. When PageSpeed doesn't answer, the report says the score leaves speed out.",
    checks: [
      {
        ids: ["cwv"],
        name: "Core Web Vitals (real visitors)",
        judged: "From the Chrome UX Report (28 days of real Chrome users, for the page or else the whole site): good passes, needs improvement is a recommendation, poor is a problem. Without enough traffic it is a note; data without an overall rating is reported as not checked.",
        source: { label: "Google: Core Web Vitals and Search", href: `${GOOGLE}/appearance/core-web-vitals` },
      },
      {
        ids: ["lighthouse"],
        name: "Lighthouse lab score",
        judged: "Lighthouse's own bands: 90 or more passes, 50 to 89 is a recommendation, under 50 is a problem. Google's page experience signals use real visitors' data, but a page that loads this slowly on a phone loses visitors whatever it ranks.",
        source: { label: "Chrome: Lighthouse performance scoring", href: "https://developer.chrome.com/docs/lighthouse/performance/performance-scoring" },
      },
    ],
  },
  {
    key: "links",
    title: "Links",
    intro: "The page's links, and up to 20 internal and 10 external ones tested (followed links only); the first 8 internal ones are read in full for the site-wide comparisons under On-page content.",
    checks: [
      {
        ids: ["broken"],
        name: "Broken links",
        judged: "Only a 404 or 410, or a domain that doesn't exist, counts as broken (a problem). A HEAD request is tried first, then GET when a server refuses HEAD.",
        source: { label: "Google: make your links crawlable", href: `${GOOGLE}/crawling-indexing/links-crawlable` },
      },
      {
        ids: ["links-unverified"],
        name: "Links we couldn't check",
        judged: "401 or 407 (sign-in required), 403, 451 or 999 (access refused), 429 (rate-limited), 5xx (server error), timeouts and bot challenges are reported as not checked, never as broken: login pages and social networks often refuse automated checks.",
      },
      {
        ids: ["internal", "anchor-empty", "anchor-generic", "nofollow-internal", "insecure-internal"],
        name: "Link text and internal links",
        judged: "No internal links, internal links with no text (in-page “#” toggles aside), generic text (“click here”, “read more”), nofollow on your own links, or internal links to http://: each a recommendation.",
      },
      {
        ids: ["internal-redirects", "links-noindex"],
        name: "Redirected and noindex links",
        judged: "Internal links we checked that reach a page on the same site through a redirect are a recommendation (a hop to a platform's file CDN or another site isn't counted). Linked pages we read that say noindex are a note: often deliberate (sign-in, thank-you pages).",
      },
      {
        ids: ["tap-to-call"],
        name: "Tap-to-call phone number",
        judged: "A recommendation, not scored, when the page shows a UK phone number and has no tel: link.",
      },
      {
        ids: ["contact-path"],
        name: "A way to get in touch",
        judged: "A recommendation, not scored, when the page has no phone number, no email link and no link to a contact or booking page.",
      },
    ],
  },
  {
    key: "images",
    title: "Images",
    intro: "Images in the HTML as served.",
    checks: [
      {
        ids: ["alt", "dimensions", "lazy"],
        name: "Alt text, dimensions, lazy loading",
        judged: "Images without an alt attribute, or more than six images with none lazy-loaded (natively or by a script), are recommendations. Images without width and height are a note: sites often size them in CSS, and the layout shift that matters is measured by Lighthouse and Core Web Vitals.",
        source: { label: "Google: image SEO best practices", href: `${GOOGLE}/appearance/google-images` },
      },
      {
        ids: ["alt-quality"],
        name: "Alt text that describes the image",
        judged: "A recommendation for alt text that is only a generic word (image, photo, logo, icon), a number, the image's own file name when it carries a number (alt=\"slidebg1\" on slidebg1.jpg), a word followed by a number, or a camera name (IMG_2041.jpg, DSC0042).",
        source: { label: "Google: image SEO best practices", href: `${GOOGLE}/appearance/google-images` },
      },
      {
        ids: ["images-broken", "images-heavy"],
        name: "Missing and oversized images",
        judged: "We request up to 12 of the page's images. Any missing (404 or 410) is a problem. Any over 500 KB, by the size the server reports, is a recommendation.",
      },
      { ids: ["formats", "none"], name: "Formats", judged: "Every image in JPEG, PNG, GIF or BMP is a note (WebP and AVIF are usually smaller). No images is a note." },
    ],
  },
  {
    key: "structured",
    title: "Structured data",
    intro:
      "Validity and Google rich-result eligibility are separate questions. Requirements follow Google Search Central's documentation for each type: missing required properties make a type ineligible for its rich result; missing recommended ones don't; neither affects ranking. Only JSON-LD is checked property by property; microdata types are listed.",
    checks: [
      {
        ids: ["jsonld-invalid", "jsonld-context"],
        name: "Valid JSON-LD",
        judged: "A block that isn't valid JSON is a problem. A block without a schema.org @context is a recommendation.",
        source: { label: "Google: structured data general guidelines", href: `${GOOGLE}/appearance/structured-data/sd-policies` },
      },
      {
        ids: ["schema", "schema-org"],
        name: "Structured data present",
        judged: "None at all is a recommendation. A homepage without Organization (or LocalBusiness or Person) markup is a recommendation.",
        source: { label: "Google: Organization structured data", href: `${GOOGLE}/appearance/structured-data/organization` },
      },
      {
        ids: ["schema-local"],
        name: "Local business markup",
        judged: "A recommendation when the homepage shows a UK postcode but its structured data has no LocalBusiness-type node (any of its specific types, such as Plumber or InsuranceAgency) and no address.",
        source: { label: "Google: local business structured data", href: `${GOOGLE}/appearance/structured-data/local-business` },
      },
      {
        ids: ["schema-fields", "schema-recommended"],
        name: "Rich-result eligibility",
        judged:
          "Required properties per type: Product (name, and offers, review or aggregateRating); Software app, including WebApplication and MobileApplication (name, offers.price, and aggregateRating or review); Breadcrumb (itemListElement); Local business (name, address); Event (name, startDate, location); Recipe (name, image); Job posting (title, description, datePosted, hiringOrganization, and jobLocation or applicantLocationRequirements); Video (name, thumbnailUrl, uploadDate); Review snippet (itemReviewed, author, reviewRating.ratingValue). Article and Organization have no required properties, so they are never called ineligible; their recommended properties are a note.",
        source: { label: "Google: structured data search gallery", href: `${GOOGLE}/appearance/structured-data/search-gallery` },
      },
      {
        ids: ["schema-retired"],
        name: "Retired rich results",
        judged: "A note for markup Google no longer shows rich results for: FAQPage (since May 2026), HowTo (2023), Course info, ClaimReview and SpecialAnnouncement (2025), and practice problems (2026). The markup does no harm.",
        source: { label: "Google: simplifying the search results page", href: "https://developers.google.com/search/blog/2025/06/simplifying-search-results" },
      },
    ],
  },
  {
    key: "social",
    title: "Social sharing",
    intro: "How shared links look. Reported, not part of the overall score: sharing isn't search.",
    checks: [
      {
        ids: ["og", "og-image-url", "twitter"],
        name: "Open Graph and X cards",
        judged: "A missing og:title or og:image, or a relative og:image URL, is a recommendation. Other missing og: tags and a missing twitter:card are notes.",
        source: { label: "The Open Graph protocol", href: "https://ogp.me/" },
      },
      {
        ids: ["og-image-live"],
        name: "Share image loads",
        judged: "We request the og:image. Missing (404 or 410), or answering with something that isn't an image, is a problem; a refusal or timeout is reported as not checked.",
      },
    ],
  },
];

/** Every documented finding id, for the coverage test. */
export const DOCUMENTED_IDS = new Set(METHOD_SECTIONS.flatMap((s) => s.checks.flatMap((c) => c.ids)));
