// Accuracy fixes in the SEO audit engine (src/lib/seo-audit), each pinned by the case that exposed it:
// bot challenges read as pages, refused links called broken, tracking URLs and their canonicals,
// structured-data eligibility, AI crawler permissions, snippet controls, scoring, and the methodology
// page covering every finding. Fixtures: tests/unit/fixtures/seo-audit.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { register } from "node:module";

register("../../scripts/content/ts-resolve.mjs", import.meta.url);
const { detectBlock, lighthouseMetChallenge } = await import("../../src/lib/seo-audit/challenge.ts");
const { auditFindings, classifyLink, robotsState } = await import("../../src/lib/seo-audit/checks.ts");
const { crawlerAccess } = await import("../../src/lib/seo-audit/crawlers.ts");
const { readPage } = await import("../../src/lib/seo-audit/page.ts");
const { isAllowed, parseRobots } = await import("../../src/lib/seo-audit/robots.ts");
const { hasProperty, richResultGaps } = await import("../../src/lib/seo-audit/schema-rules.ts");
const { categoryScores, overallScore, partialScore, PARTIAL_CAP, prioritise } = await import("../../src/lib/seo-audit/score.ts");
const { trackingParams, withoutTracking } = await import("../../src/lib/seo-audit/url.ts");
const { DOCUMENTED_IDS } = await import("../../src/lib/seo-audit/methodology.ts");
const { auditLine, journeyLines } = await import("../../src/lib/enquiry-journey.ts");

const fixture = (name) => readFileSync(new URL(`./fixtures/seo-audit/${name}`, import.meta.url), "utf8");
const NORMAL = fixture("normal.html").replace("WORDS", "Planting plans and garden builds. ".repeat(60));
const byId = (findings) => Object.fromEntries(findings.map((f) => [f.id, f]));

const fetched = (over = {}) => ({
  requestedUrl: "https://example.com/garden-design",
  finalUrl: "https://example.com/garden-design",
  status: 200,
  headers: { "content-type": "text/html; charset=utf-8", "content-encoding": "br", "strict-transport-security": "max-age=31536000" },
  redirects: [],
  htmlBytes: 8000,
  transferBytes: 2400,
  truncated: false,
  ttfbMs: 180,
  ...over,
});
const site = (over = {}) => ({
  robots: { url: "https://example.com/robots.txt", status: 200, text: "User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml" },
  sitemap: { url: "https://example.com/sitemap.xml", status: 200, kind: "urlset", urlCount: 12, listsPage: true, source: "robots" },
  http: { status: 301, location: "https://example.com/garden-design" },
  twin: { host: "www.example.com", status: 301, finalUrl: "https://example.com/" },
  linkChecks: [],
  ...over,
});

/* ---------- Bot challenges ---------- */

test("challenge pages are recognised by their headers and page text", () => {
  const vercel = detectBlock(403, { "x-vercel-mitigated": "challenge", server: "Vercel" }, fixture("vercel-challenge.html"));
  assert.deepEqual([vercel.kind, vercel.provider], ["challenge", "Vercel"]);
  assert.deepEqual(detectBlock(403, { server: "Vercel" }, fixture("vercel-challenge.html")).provider, "Vercel", "the page title alone is enough");
  const cloudflare = detectBlock(403, { server: "cloudflare" }, fixture("cloudflare-challenge.html"));
  assert.deepEqual([cloudflare.kind, cloudflare.provider], ["challenge", "Cloudflare"]);
  assert.equal(detectBlock(200, { "cf-mitigated": "challenge" }, "").provider, "Cloudflare", "Cloudflare's header counts at any status");
  assert.equal(detectBlock(202, { "x-amzn-waf-action": "challenge" }, "").provider, "AWS WAF");
  assert.equal(detectBlock(403, { server: "nginx" }, "<h1>Forbidden</h1>").kind, "refused", "a plain 403 is a refusal we can't see past");
  assert.equal(detectBlock(429, { "retry-after": "60" }, "").kind, "rate-limited");
});

test("a real page that mentions challenges is not mistaken for one", () => {
  const article = "<html><head><title>Just a moment...</title></head><body>Why Cloudflare shows challenges.cloudflare.com pages</body></html>";
  assert.equal(detectBlock(200, { server: "cloudflare" }, article), null, "page-text signatures only count on error responses");
  assert.equal(detectBlock(200, {}, NORMAL), null);
  assert.equal(detectBlock(404, {}, "<title>Not found</title>"), null, "a 404 is the page's own answer, not protection");
  assert.equal(detectBlock(200, { "x-datadome": "protected" }, NORMAL), null, "DataDome marks every response; a 200 is the page");
  assert.equal(detectBlock(403, { "x-datadome": "protected" }, "").provider, "DataDome");
});

test("a blocked page is not scored as content: no false failures from the challenge", () => {
  const blocked = detectBlock(403, { "x-vercel-mitigated": "challenge" }, fixture("vercel-challenge.html"));
  const findings = auditFindings(fetched({ status: 403, headers: { "content-type": "text/html", "x-vercel-mitigated": "challenge", "x-robots-tag": "noindex" }, blocked }), null, site());
  const f = byId(findings);
  assert.equal(f.blocked.severity, "unverified");
  assert.match(f.blocked.detail, /not proof that search engines are blocked/);
  for (const id of ["status", "content-type", "noindex", "title", "h1", "canonical", "og", "schema", "ttfb", "hsts", "words"]) assert.equal(f[id], undefined, `${id} must not be judged from a challenge page`);
  assert.equal(f.robots.severity, "pass", "site-wide checks that did complete still report");
  assert.ok(!findings.some((x) => x.severity === "fail"), "nothing on the page is called a failure");
});

test("Google's test behind the same bot protection is recognised, Cloudflare's passive scripts are not", () => {
  const requests = (...urls) => ({ "network-requests": { details: { items: urls.map((url) => ({ url })) } } });
  assert.equal(lighthouseMetChallenge({ "http-status-code": { score: 0 } }), true, "an error status means the page wasn't reached");
  assert.equal(lighthouseMetChallenge(requests("https://kew.org/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1")), true);
  assert.equal(lighthouseMetChallenge(requests("https://geo.captcha-delivery.com/captcha/")), true);
  assert.equal(lighthouseMetChallenge(requests("https://example.com/cdn-cgi/challenge-platform/scripts/jsd/main.js")), false, "bot detection on an ordinary page");
  assert.equal(lighthouseMetChallenge(requests("https://challenges.cloudflare.com/turnstile/v0/api.js")), false, "a form's Turnstile CAPTCHA");
  assert.equal(lighthouseMetChallenge({ "http-status-code": { score: 1 }, ...requests("https://example.com/") }), false);
});

test("a blocked page gets a partial score only with speed data, and never reaches “Good”", () => {
  const blocked = detectBlock(403, { server: "cloudflare" }, fixture("cloudflare-challenge.html"));
  const siteWide = auditFindings(fetched({ status: 403, headers: { "content-type": "text/html", server: "cloudflare" }, blocked }), null, site());
  assert.equal(partialScore(categoryScores(siteWide), siteWide), null, "a few site-wide checks are too little to score");
  const fast = [...siteWide, { id: "lighthouse", category: "performance", severity: "pass", weight: 10, title: "", detail: "" }, { id: "cwv", category: "performance", severity: "pass", weight: 10, title: "", detail: "" }];
  const partial = partialScore(categoryScores(fast), fast);
  assert.ok(partial && partial.score <= PARTIAL_CAP, `partial score ${partial?.score} stays below “Good”`);
  const slow = [...siteWide, { id: "lighthouse", category: "performance", severity: "fail", weight: 10, title: "", detail: "" }];
  assert.ok(partialScore(categoryScores(slow), slow).score < partial.score, "speed still moves it");
});

test("robots.txt and sitemap answered by protection are unverified, not missing", () => {
  const f = byId(auditFindings(fetched(), readPage(NORMAL, "https://example.com/garden-design"), site({ robots: { url: "x", status: 403, text: null, blocked: true }, sitemap: { url: "s", status: 403, kind: "unreachable", urlCount: 0, listsPage: null, source: "default" } })));
  assert.equal(f.robots.severity, "unverified");
  assert.equal(f.sitemap.severity, "unverified");
  assert.equal(f["ai-crawlers"].severity, "unverified");
  assert.equal(robotsState({ robots: { status: 404, text: null } }), "none", "a 404 robots.txt means everything is allowed");
  assert.equal(robotsState({ robots: { status: 429, text: null } }), "unknown");
});

/* ---------- Links ---------- */

test("link outcomes: only missing pages and dead domains are broken", () => {
  assert.equal(classifyLink(404), "broken");
  assert.equal(classifyLink(410), "broken");
  assert.equal(classifyLink(null, "dns"), "broken");
  assert.equal(classifyLink(null, "timeout"), "unknown");
  assert.equal(classifyLink(null, "refused"), "restricted", "a server hanging up on us is a refusal, not a broken link");
  assert.equal(classifyLink(401), "auth");
  assert.equal(classifyLink(403), "restricted");
  assert.equal(classifyLink(999), "restricted", "LinkedIn's anti-bot status");
  assert.equal(classifyLink(429), "rate-limited");
  assert.equal(classifyLink(503), "unavailable");
  assert.equal(classifyLink(200, null, true), "restricted", "a challenge served with 200 is not the page");
  assert.equal(classifyLink(301), "ok");
});

test("restricted links are reported as unchecked, not broken (the gov.uk and ahrefs false positives)", () => {
  const linkChecks = [
    { url: "https://www.linkedin.com/company/example", status: 999, internal: false },
    { url: "https://example.com/login", status: 403, internal: true },
    { url: "https://app.example.com/user/login", status: 401, internal: false },
    { url: "https://example.com/about", status: 200, internal: true },
  ];
  const f = byId(auditFindings(fetched(), readPage(NORMAL, "https://example.com/garden-design"), site({ linkChecks })));
  assert.equal(f.broken.severity, "pass");
  assert.match(f.broken.title, /1 link we could check/);
  assert.equal(f["links-unverified"].severity, "unverified");
  assert.equal(f["links-unverified"].evidence.length, 3);
  assert.match(f["links-unverified"].evidence.join(), /999 .*access refused.*403 .*access refused.*401 .*sign-in required/s);

  const withMissing = byId(auditFindings(fetched(), readPage(NORMAL, "https://example.com/garden-design"), site({ linkChecks: [...linkChecks, { url: "https://example.com/old-page", status: 404, internal: true }] })));
  assert.equal(withMissing.broken.severity, "fail");
  assert.deepEqual(withMissing.broken.evidence, ["404 https://example.com/old-page"]);
});

/* ---------- Tracking parameters and canonicals ---------- */

test("tracking parameters are removed; meaningful ones are kept", () => {
  const url = new URL("https://example.com/shop?page=2&utm_source=news&gclid=abc&fbclid=x&ref=home");
  assert.deepEqual(trackingParams(url), ["utm_source", "gclid", "fbclid"]);
  assert.equal(withoutTracking(url).href, "https://example.com/shop?page=2&ref=home");
  assert.equal(withoutTracking(new URL("https://www.gov.uk/?utm_source=newsletter")).href, "https://www.gov.uk/", "no stray ? left behind");
});

test("a tracking URL whose canonical drops the tracking is correct (the gov.uk false positive)", () => {
  const page = readPage(NORMAL, "https://example.com/garden-design?utm_source=newsletter&utm_medium=email");
  const f = byId(auditFindings(fetched({ finalUrl: "https://example.com/garden-design?utm_source=newsletter&utm_medium=email" }), page, site()));
  assert.equal(f.canonical.severity, "pass");
  assert.match(f.canonical.detail, /utm_source, utm_medium/);
});

test("genuine canonical mismatches are still reported", () => {
  const elsewhere = readPage(NORMAL.replace('href="https://example.com/garden-design">', 'href="https://example.com/services">'), "https://example.com/garden-design");
  assert.equal(byId(auditFindings(fetched(), elsewhere, site())).canonical.severity, "warn", "a canonical to another page");

  const paged = readPage(NORMAL, "https://example.com/garden-design?page=2&utm_source=x");
  const f = byId(auditFindings(fetched({ finalUrl: "https://example.com/garden-design?page=2&utm_source=x" }), paged, site()));
  assert.equal(f.canonical.severity, "warn", "?page=2 is a different page, so a canonical to page one is flagged");
  assert.match(f.canonical.title, /different page/);

  const slash = readPage(NORMAL.replace('href="https://example.com/garden-design">', 'href="https://example.com/garden-design/">'), "https://example.com/garden-design");
  assert.match(byId(auditFindings(fetched(), slash, site())).canonical.title, /differs slightly/);
});

/* ---------- Structured data ---------- */

test("rich-result eligibility follows Google's required properties, not its recommended ones", () => {
  const page = readPage(fixture("structured-data.html"), "https://example.com/widget");
  const f = byId(auditFindings(fetched({ finalUrl: "https://example.com/widget" }), page, site()));
  assert.equal(f["jsonld-invalid"].severity, "fail", "the broken Product block");
  assert.equal(f["jsonld-context"].severity, "warn", "the Organization block has no @context");
  assert.equal(f["schema-fields"].severity, "warn");
  assert.deepEqual(f["schema-fields"].evidence, ["WebApplication (Software app): needs aggregateRating or review"], "a free app with price 0 still needs a rating or review; the remote JobPosting is eligible");
  assert.match(f["schema-recommended"].evidence.join(), /BlogPosting: could add image, datePublished, author/);
  assert.equal(f["schema-retired"].severity, "info");
  assert.match(f["schema-retired"].evidence.join(), /FAQPage: FAQ rich results, since May 2026/);
});

test("schema rules: nested paths, alternatives and zero prices", () => {
  assert.equal(hasProperty({ offers: [{ price: 0 }] }, "offers.price"), true, "a price of 0 is present");
  assert.equal(hasProperty({ offers: { priceCurrency: "GBP" } }, "offers.price"), false);
  assert.equal(hasProperty({ review: { author: "A" } }, "aggregateRating|review"), true);
  assert.deepEqual(richResultGaps("SoftwareApplication", { name: "A", offers: { price: "0" }, aggregateRating: { ratingValue: 4.5, ratingCount: 10 } }).missingRequired, []);
  assert.deepEqual(richResultGaps("Article", {}).missingRequired, [], "Article has no required properties");
  assert.deepEqual(richResultGaps("JobPosting", { title: "x", description: "y", datePublished: "2026-01-01", hiringOrganization: {}, jobLocation: {} }).missingRequired, ["datePosted"], "JobPosting needs datePosted, not datePublished");
  assert.equal(richResultGaps("Thing", {}), null);
});

/* ---------- AI crawlers and snippet controls ---------- */

test("robots.txt: the most specific group applies alone", () => {
  const robots = parseRobots("User-agent: Googlebot\nDisallow: /private\n\nUser-agent: Googlebot-News\nDisallow: /news-only");
  assert.equal(isAllowed(robots, "googlebot-news", "/private").allowed, true, "the Googlebot-News group replaces the Googlebot group");
  assert.equal(isAllowed(robots, "googlebot-news", "/news-only").allowed, false);
  assert.equal(isAllowed(robots, "googlebot-image", "/private").allowed, false, "without its own group, Googlebot-Image follows Googlebot");
});

test("AI crawlers: training, search and user fetchers are judged separately", () => {
  const robots = parseRobots("User-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: Google-Extended\nDisallow: /\n\nUser-agent: PerplexityBot\nDisallow: /garden-design\n\nUser-agent: Googlebot\nDisallow: /admin\n\nUser-agent: *\nAllow: /");
  const access = Object.fromEntries(crawlerAccess(robots, "read", "/garden-design").map((c) => [c.token, c]));
  assert.equal(access.GPTBot.robots, "blocked");
  assert.equal(access["OAI-SearchBot"].robots, "allowed", "blocking GPTBot doesn't block ChatGPT search");
  assert.equal(access["Google-Extended"].robots, "blocked");
  assert.equal(access.Googlebot.robots, "allowed", "Google-Extended doesn't touch Googlebot");
  assert.equal(access.PerplexityBot.robots, "blocked");
  assert.equal(access.PerplexityBot.rule, "Disallow: /garden-design");
  assert.match(access["Perplexity-User"].note, /ignores robots\.txt/);
  assert.equal(crawlerAccess(parseRobots("User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nAllow: /"), "read", "/x").find((c) => c.token === "Applebot").robots, "blocked", "Applebot follows Googlebot's rules when it has none of its own");

  const f = byId(auditFindings(fetched(), readPage(NORMAL, "https://example.com/garden-design"), site({ robots: { url: "r", status: 200, text: "User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\n\nUser-agent: PerplexityBot\nDisallow: /garden-design" } })));
  assert.equal(f["ai-crawlers"].severity, "warn", "a blocked AI search crawler is worth checking");
  assert.match(f["ai-crawlers"].evidence.join(), /PerplexityBot/);
  assert.equal(f["ai-training"].severity, "info", "opting out of training is a choice, not a problem");
  assert.equal(f["ai-crawlers"].weight, 0, "AI access never moves the score");
});

test("snippet controls: nosnippet, max-snippet and data-nosnippet", () => {
  const withMeta = (meta, body = "") => readPage(NORMAL.replace("<head>", `<head>${meta}`).replace("<body>", `<body>${body}`), "https://example.com/garden-design");
  const run = (page, headers = {}) => byId(auditFindings(fetched({ headers: { ...fetched().headers, ...headers } }), page, site()));
  assert.equal(run(withMeta('<meta name="robots" content="nosnippet">')).nosnippet.severity, "warn");
  assert.match(run(withMeta('<meta name="robots" content="nosnippet">')).nosnippet.detail, /AI Overviews/);
  assert.equal(run(withMeta(""), { "x-robots-tag": "nosnippet" }).nosnippet.severity, "warn", "the header counts too");
  assert.equal(run(withMeta('<meta name="robots" content="max-snippet:0">')).nosnippet.severity, "warn", "max-snippet:0 is nosnippet");
  assert.equal(run(withMeta('<meta name="robots" content="max-snippet:20">'))["max-snippet"].severity, "warn");
  assert.equal(run(withMeta('<meta name="robots" content="max-snippet:160">'))["max-snippet"].severity, "info");
  assert.equal(run(withMeta('<meta name="robots" content="max-snippet:-1">')).snippets.severity, "pass", "-1 means no limit");
  const nos = run(withMeta("", '<div data-nosnippet>Private</div><p data-nosnippet>Ignored</p>'));
  assert.equal(nos["data-nosnippet"].severity, "info");
  assert.equal(nos["data-nosnippet-invalid"].severity, "warn", "Google ignores it on <p>");
});

test("a 200 page that says it wasn't found is flagged as a likely soft 404, without moving the score", () => {
  const page = readPage("<!doctype html><html lang=en><head><title>Page not found — Example</title></head><body><h1>Sorry, that page doesn't exist</h1></body></html>", "https://example.com/gone");
  const f = byId(auditFindings(fetched({ finalUrl: "https://example.com/gone" }), page, site()));
  assert.equal(f["soft-404"].severity, "warn");
  assert.equal(f["soft-404"].weight, 0);
  assert.equal(byId(auditFindings(fetched(), readPage(NORMAL, "https://example.com/garden-design"), site()))["soft-404"], undefined);
});

/* ---------- Scoring ---------- */

test("preferences are notes: a good page with a short title, long description and a short text scores well", () => {
  const html = NORMAL.replace(/<title>.*<\/title>/, "<title>Gardens</title>").replace(/content="Garden design and planting[^"]*"/, `content="${"Garden design. ".repeat(20)}"`).replace(/Planting plans and garden builds\. /g, "Hello ").replace("</body>", `<p>${"We design and plant gardens across the county. ".repeat(18)}</p></body>`);
  const findings = prioritise(auditFindings(fetched(), readPage(html, "https://example.com/garden-design"), site()));
  const f = byId(findings);
  assert.equal(f["title-length"].severity, "info");
  assert.equal(f["description-length"].severity, "info");
  assert.equal(f.words.severity, "info", "a short page (100–300 words) is a note");
  const score = overallScore(categoryScores(findings), findings);
  assert.ok(score >= 95, `nothing here is an SEO problem (got ${score})`);

  const empty = byId(auditFindings(fetched(), readPage(NORMAL.replace(/Planting plans and garden builds\. /g, ""), "https://example.com/garden-design"), site()));
  assert.equal(empty.words.severity, "warn", "almost no text (under 100 words) is a real gap, not a preference");
});

test("unverified, info, social and AI access never count towards the score", () => {
  const findings = [
    { id: "a", category: "content", severity: "pass", weight: 4, title: "", detail: "" },
    { id: "b", category: "links", severity: "unverified", weight: 7, title: "", detail: "" },
    { id: "c", category: "social", severity: "warn", weight: 5, title: "", detail: "" },
    { id: "d", category: "access", severity: "warn", weight: 0, title: "", detail: "" },
  ];
  const categories = categoryScores(findings);
  assert.equal(categories.find((c) => c.key === "links").score, null);
  assert.equal(overallScore(categories, findings), 100, "only the content pass counts");
  assert.deepEqual(prioritise(findings).map((f) => f.id), ["c", "d", "b", "a"], "recommendations before unchecked before passes");
});

/* ---------- Methodology and the enquiry handoff ---------- */

test("every finding the engine can produce is documented on the methodology page", () => {
  const source = readFileSync(new URL("../../src/lib/seo-audit/checks.ts", import.meta.url), "utf8");
  const ids = new Set([...source.matchAll(/push\(\s*"[a-z]+",\s*"([a-z0-9-]+)"/g)].map((m) => m[1]));
  for (const m of source.matchAll(/id: "([a-z0-9-]+)"/g)) ids.add(m[1]);
  assert.ok(ids.size > 60, `found ${ids.size} ids`);
  const missing = [...ids].filter((id) => !DOCUMENTED_IDS.has(id));
  assert.deepEqual(missing, [], "add these to src/lib/seo-audit/methodology.ts");
});

test("the audit a visitor ran travels with their enquiry, sanitised", () => {
  assert.equal(auditLine({ page: "example.com/garden-design", score: 72, problems: 2 }), "SEO audit run: example.com/garden-design (score 72/100, 2 to fix)");
  assert.equal(auditLine({ page: "example.com", score: null, problems: 0 }), "SEO audit run: example.com (no score (the page couldn't be read), 0 to fix)");
  assert.equal(auditLine({ page: "<script>alert(1)</script>", score: 50, problems: 1 }), "");
  assert.equal(auditLine({ page: "https://example.com/x", score: 50 }), "", "host and path only, no scheme");
  assert.equal(auditLine({ page: "example.com", score: 500, problems: -1 }), "SEO audit run: example.com (no score (the page couldn't be read))");
  assert.deepEqual(journeyLines({ entry: "/tools/seo-audit", previous: "/tools/seo-audit", audit: { page: "example.com", score: 90, problems: 0 } }), [
    "First page: /tools/seo-audit (direct or unknown)",
    "SEO audit run: example.com (score 90/100, 0 to fix)",
  ]);
});
