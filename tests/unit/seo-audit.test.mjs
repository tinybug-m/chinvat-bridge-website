// The SEO audit engine's pure parts (src/lib/seo-audit): URL safety, robots.txt, page reading, checks, scores.
import assert from "node:assert/strict";
import { test } from "node:test";
import { register } from "node:module";

register("../../scripts/content/ts-resolve.mjs", import.meta.url);
const { isPublicAddress, normaliseTarget } = await import("../../src/lib/seo-audit/url.ts");
const { isAllowed, parseRobots } = await import("../../src/lib/seo-audit/robots.ts");
const { readPage } = await import("../../src/lib/seo-audit/page.ts");
const { auditFindings, titlePixels } = await import("../../src/lib/seo-audit/checks.ts");
const { categoryScores, overallScore, prioritise, CRITICAL_CAP } = await import("../../src/lib/seo-audit/score.ts");

test("private, reserved and metadata addresses are never public", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::a9fe:a9fe", "2002:7f00:1::", "224.0.0.1"]) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  for (const ip of ["93.184.215.14", "8.8.8.8", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) assert.equal(isPublicAddress(ip), true, ip);
});

test("targets: https assumed, only public web addresses on standard ports", () => {
  assert.equal(normaliseTarget("example.com").url?.href, "https://example.com/");
  assert.equal(normaliseTarget("  http://Example.com/a#b ").url?.href, "http://example.com/a");
  for (const bad of ["", "localhost", "http://localhost:3000", "ftp://example.com", "http://127.0.0.1", "http://[::1]/", "http://169.254.169.254/latest", "https://user:pw@example.com", "https://example.com:8443", "intranet", "printer.local", "http://0x7f000001", "http://2130706433"]) {
    assert.equal(normaliseTarget(bad).ok, false, bad);
  }
});

test("robots.txt: the most specific group and the longest rule decide; Allow wins a tie", () => {
  const robots = parseRobots(`User-agent: *\nDisallow: /private\nAllow: /private/open\n\nUser-agent: Googlebot\nUser-agent: Bingbot\nDisallow: /no-google$\nDisallow: /*.pdf$\n\nSitemap: https://example.com/sitemap.xml`);
  assert.deepEqual(robots.sitemaps, ["https://example.com/sitemap.xml"]);
  assert.equal(isAllowed(robots, "googlebot", "/private/x").allowed, true, "googlebot's own group replaces *");
  assert.equal(isAllowed(robots, "googlebot", "/no-google").allowed, false);
  assert.equal(isAllowed(robots, "googlebot", "/no-google/x").allowed, true, "$ anchors the end");
  assert.equal(isAllowed(robots, "googlebot", "/files/a.pdf").allowed, false);
  assert.equal(isAllowed(robots, "otherbot", "/private/x").allowed, false);
  assert.equal(isAllowed(robots, "otherbot", "/private/open/1").allowed, true);
  assert.equal(isAllowed(parseRobots("User-agent: *\nDisallow:"), "googlebot", "/").allowed, true, "empty Disallow allows all");
});

const HTML = `<!doctype html><html lang="en-GB"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Example page about widgets and gadgets for sale</title>
<meta name="description" content="Short.">
<link rel="canonical" href="/page"><link rel="icon" href="/favicon.ico">
<meta property="og:title" content="Example"><meta name="twitter:card" content="summary">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Ex"},{"@type":"Article","headline":"x"}]}</script>
<script type="application/ld+json">{ broken </script>
</head><body><h1>Widgets</h1><h3>Skipped</h3>
<a href="/a">About widgets</a><a href="https://other.example/x" rel="nofollow">click here</a><a href="/icon"><img src="i.png"></a>
<img src="a.jpg" alt="A" width="1" height="1"><img src="http://cdn.example.com/b.jpg">
<script>var words = "not counted";</script><p>${"word ".repeat(120)}</p></body></html>`;

const fetched = (over = {}) => ({
  requestedUrl: "https://example.com/page",
  finalUrl: "https://example.com/page",
  status: 200,
  headers: { "content-type": "text/html; charset=utf-8", "content-encoding": "br", "strict-transport-security": "max-age=1" },
  redirects: [],
  htmlBytes: 5000,
  transferBytes: 1500,
  truncated: false,
  ttfbMs: 200,
  ...over,
});
const site = (over = {}) => ({
  robots: { url: "https://example.com/robots.txt", status: 200, text: "User-agent: *\nAllow: /" },
  sitemap: { url: "https://example.com/sitemap.xml", status: 200, kind: "urlset", urlCount: 3, listsPage: true, source: "robots" },
  http: { status: 301, location: "https://example.com/page" },
  twin: { host: "www.example.com", status: 301, finalUrl: "https://example.com/" },
  linkChecks: [{ url: "https://example.com/a", status: 404, internal: true }],
  ...over,
});
const byId = (findings) => Object.fromEntries(findings.map((f) => [f.id, f]));

test("readPage reads what a crawler reads", () => {
  const page = readPage(HTML, "https://example.com/page");
  assert.equal(page.lang, "en-GB");
  assert.equal(page.titles[0], "Example page about widgets and gadgets for sale");
  assert.deepEqual(page.headings.map((h) => h.level), [1, 3]);
  assert.equal(page.jsonLd.length, 2);
  assert.ok(page.jsonLd[1].error);
  assert.ok(page.wordCount >= 120 && page.wordCount < 140, `scripts are not text (${page.wordCount})`);
  assert.equal(page.links.find((l) => l.href === "/icon").text, "", "an image link with no alt has no text");
  assert.deepEqual(page.insecureResources, ["http://cdn.example.com/b.jpg"]);
});

test("checks find the planted problems and credit what is right", () => {
  const f = byId(auditFindings(fetched(), readPage(HTML, "https://example.com/page"), site()));
  assert.equal(f.status.severity, "pass");
  assert.equal(f.noindex.severity, "pass");
  assert.equal(f.canonical.severity, "pass", "a relative canonical to itself is fine");
  assert.equal(f.title.severity, "pass");
  assert.equal(f.description.severity, "pass", "a description is present; its length is only a note");
  assert.equal(f["description-length"].severity, "info");
  assert.equal(f["heading-order"].severity, "info", "a skipped level is an accessibility note, not an SEO deduction");
  assert.equal(f["jsonld-invalid"].severity, "fail");
  assert.equal(f["schema-fields"].severity, "pass", "Article and Organization have no required properties");
  assert.match(f["schema-recommended"].evidence.join(), /Article: could add image, datePublished, author/);
  assert.equal(f.broken.severity, "fail");
  assert.equal(f["anchor-empty"].severity, "warn");
  assert.equal(f["anchor-generic"].severity, "warn");
  assert.equal(f["mixed-content"].severity, "fail");
  assert.equal(f.alt.severity, "warn", "missing alt text is a recommendation");
  assert.equal(f.og.severity, "warn", "sharing tags are a recommendation, not a search problem");
  assert.equal(f["http-redirect"].severity, "pass");
  assert.equal(f.www.severity, "pass");
});

test("noindex, robots blocks and errors are critical and cap the score", () => {
  const page = readPage(HTML.replace("<head>", '<head><meta name="robots" content="noindex, follow">'), "https://example.com/page");
  const findings = prioritise(auditFindings(fetched(), page, site({ robots: { url: "x", status: 200, text: "User-agent: Googlebot\nDisallow: /page" } })));
  const f = byId(findings);
  assert.equal(f.noindex.severity, "fail");
  assert.equal(f.robots.severity, "fail");
  assert.ok(findings[0].critical, "critical failures sort first");
  assert.ok(overallScore(categoryScores(findings), findings) <= CRITICAL_CAP);

  const header = byId(auditFindings(fetched({ headers: { "content-type": "text/html", "x-robots-tag": "otherbot: noindex" } }), readPage(HTML, "https://example.com/page"), site()));
  assert.equal(header.noindex.severity, "pass", "an X-Robots-Tag for another crawler doesn't apply to Google");
});

test("scores: pass earns the weight, warn half, fail none; info is not scored", () => {
  const findings = [
    { id: "a", category: "content", severity: "pass", weight: 2, title: "", detail: "" },
    { id: "b", category: "content", severity: "warn", weight: 2, title: "", detail: "" },
    { id: "c", category: "content", severity: "info", weight: 0, title: "", detail: "" },
  ];
  const content = categoryScores(findings).find((c) => c.key === "content");
  assert.equal(content.score, 75);
  assert.equal(categoryScores(findings).find((c) => c.key === "links").score, null);
  assert.equal(overallScore(categoryScores(findings), findings), 75, "only scored categories count");
});

test("false positives the homepage exposed: title width, CDN cache hits, next/image fill", () => {
  const ours = "AI, Automation & Software for Small Businesses — Chinvat Bridge";
  assert.ok(Math.abs(titlePixels(ours) - 589) <= 6, `63 characters, measured 589 px in 20px Arial (got ${titlePixels(ours)})`);
  assert.ok(titlePixels("W".repeat(40)) > 600, "wide letters overflow sooner than the character count suggests");

  const html = HTML.replace("<title>Example page about widgets and gadgets for sale</title>", `<title>${ours}</title>`).replace(
    '<img src="a.jpg" alt="A" width="1" height="1">',
    '<img src="a.jpg" alt="A" style="position:absolute;height:100%;width:100%;inset:0">',
  );
  const page = readPage(html, "https://example.com/page");
  const f = byId(auditFindings(fetched({ ttfbMs: 1200, headers: { "content-type": "text/html", "x-vercel-cache": "HIT" } }), page, site()));
  assert.equal(f.title.severity, "pass");
  assert.equal(f.ttfb.severity, "pass", "a cache hit's wait is distance, not the server");
  assert.deepEqual(f.dimensions.evidence, ["i.png", "http://cdn.example.com/b.jpg"], "a fill image sized inline is not flagged");
  assert.equal(byId(auditFindings(fetched({ ttfbMs: 1200 }), page, site())).ttfb.severity, "warn");
});

test("deeper checks: pages across the site, missing pages, canonical targets, sitemap URLs, share image", () => {
  const page = readPage(HTML, "https://example.com/page");
  const shared = "Example page about widgets and gadgets for sale";
  const pages = [
    { url: "https://example.com/a", title: shared, description: "Same.", h1: "A", canonical: null, noindex: false },
    { url: "https://example.com/b", title: shared, description: null, h1: null, canonical: null, noindex: false },
    { url: "https://example.com/c?sort=1", title: shared, description: "C", h1: "C", canonical: "https://example.com/c", noindex: false },
    { url: "https://example.com/login", title: "Sign in", description: null, h1: null, canonical: null, noindex: true },
  ];
  const f = byId(
    auditFindings(
      fetched(),
      page,
      site({
        pages,
        missingPage: { url: "https://example.com/missing", status: 200, finalUrl: "https://example.com/" },
        canonicalTarget: { url: "https://example.com/old", status: 200, outcome: "ok", redirected: true, noindex: false },
        ogImage: { url: "https://example.com/og.png", status: 404, outcome: "broken", contentType: "text/html" },
        sitemapSample: [
          { url: "https://example.com/x", status: 200, outcome: "ok", redirected: false },
          { url: "https://example.com/y", status: 404, outcome: "broken", redirected: false },
          { url: "https://example.com/z", status: 200, outcome: "ok", redirected: true },
          { url: "https://example.com/w", status: 403, outcome: "restricted", redirected: false },
        ],
        linkChecks: [
          { url: "https://example.com/a", status: 200, internal: true, outcome: "ok", redirected: true },
          { url: "https://example.com/b", status: 200, internal: true, outcome: "ok", redirected: false },
        ],
      }),
    ),
  );
  assert.equal(f["titles-unique"].severity, "fail", "all three comparable pages share a title");
  assert.match(f["titles-unique"].title, /^3 of the 3 /, "noindex pages and pages canonicalised elsewhere are left out");
  assert.equal(f["sampled-basics"].severity, "warn");
  assert.equal(f["missing-pages"].severity, "warn");
  assert.match(f["missing-pages"].title, /homepage/);
  assert.equal(f["canonical-target"].severity, "warn", "a redirecting canonical is a recommendation");
  assert.equal(f["og-image-live"].severity, "fail");
  assert.equal(f["sitemap-health"].severity, "fail");
  assert.equal(f["sitemap-health"].evidence.length, 2, "a refused sitemap URL is not held against the site");
  assert.equal(f["internal-redirects"].severity, "warn");
  assert.equal(f["links-noindex"].severity, "info");

  const healthy = byId(
    auditFindings(
      fetched(),
      page,
      site({
        missingPage: { url: "https://example.com/missing", status: 404, finalUrl: "https://example.com/missing" },
        canonicalTarget: { url: "https://example.com/other", status: 403, outcome: "restricted", redirected: false, noindex: false },
        sitemapSample: [{ url: "https://example.com/x", status: 200, outcome: "ok", redirected: false }],
      }),
    ),
  );
  assert.equal(healthy["missing-pages"].severity, "pass");
  assert.equal(healthy["sitemap-health"].severity, "pass");
  assert.equal(healthy["canonical-target"].severity, "unverified", "a refusal is not a failure");
  assert.equal(healthy["titles-unique"], undefined, "no comparison without sampled pages");

  const challenged = byId(auditFindings(fetched({ blocked: { kind: "challenge", provider: "Cloudflare" } }), null, site({ missingPage: { url: "x", status: 200, finalUrl: "x" } })));
  assert.equal(challenged["missing-pages"], undefined, "nothing is judged behind bot protection");
});

test("deeper checks: placeholder titles and text, poor alt text, blocked scripts, notes that don't score", () => {
  const html = HTML.replace("<title>Example page about widgets and gadgets for sale</title>", "<title>Home | Acme</title>")
    .replace('<img src="a.jpg" alt="A"', '<img src="a.jpg" alt="IMG_2041.jpg"')
    .replace("<p>", '<script src="/assets/app.js"></script><p>Lorem ipsum dolor sit amet. ');
  const page = readPage(html, "https://example.com/Some_Page");
  assert.deepEqual(page.renderResources, ["https://example.com/assets/app.js"]);
  const f = byId(auditFindings(fetched({ finalUrl: "https://example.com/Some_Page" }), page, site({ robots: { url: "x", status: 200, text: "User-agent: *\nDisallow: /assets/" } })));
  assert.equal(f.title.severity, "warn", "“Home | Acme” is a placeholder before the brand");
  assert.equal(f["placeholder-text"].severity, "fail");
  assert.equal(f["alt-quality"].severity, "warn");
  assert.equal(f["robots-resources"].severity, "fail");
  assert.equal(f.url.severity, "info");
  assert.equal(f.url.weight, 0, "URL style is a note, not a score");

  const ok = byId(auditFindings(fetched(), readPage(HTML, "https://example.com/page"), site()));
  for (const id of ["placeholder-text", "title-stuffing", "url", "alt-quality"]) assert.equal(ok[id], undefined, id);
  assert.equal(ok["robots-resources"], undefined, "no own scripts, nothing to judge");
  const stuffed = byId(auditFindings(fetched(), readPage(HTML.replace(/<title>[^<]*<\/title>/, "<title>Plumber London | Best Plumber | Cheap Plumber</title>"), "https://example.com/page"), site()));
  assert.equal(stuffed["title-stuffing"].severity, "warn");
});

test("PageSpeed: Lighthouse SEO failures are reported under Technical and replaced on rescoring", async () => {
  const { performanceFindings, PSI_FINDING_IDS } = await import("../../src/lib/seo-audit/checks.ts");
  const findings = byId(
    performanceFindings({
      strategy: "mobile",
      scores: { performance: 95, accessibility: 90, bestPractices: 90, seo: 92 },
      lab: [],
      field: null,
      opportunities: [],
      seoIssues: [{ id: "crawlable-anchors", title: "Links are not crawlable" }],
    }),
  );
  assert.equal(findings["lighthouse-seo"].severity, "warn", "a failed check is a recommendation even at 92");
  assert.equal(findings["lighthouse-seo"].category, "technical");
  assert.deepEqual(findings["lighthouse-seo"].evidence, ["Links are not crawlable"]);
  for (const id of Object.keys(findings)) assert.ok(PSI_FINDING_IDS.has(id), id);
});

test("PageSpeed: every SEO audit with an answer is listed in plain words, failures first", async () => {
  const { googleChecks } = await import("../../src/lib/seo-audit/google-checks.ts");
  const refs = ["document-title", "meta-description", "canonical", "image-alt", "structured-data", "brand-new"].map((id) => ({ id, weight: id === "structured-data" ? 0 : 1 }));
  const audits = { "document-title": { score: 1 }, "meta-description": { score: 0 }, canonical: { score: null }, "structured-data": { score: 1 }, "brand-new": { score: 1, title: "A new audit" } };
  assert.deepEqual(googleChecks({ categories: { seo: { auditRefs: refs } }, audits }), [
    { id: "meta-description", passed: false, title: "The page has no description for search results" },
    { id: "document-title", passed: true, title: "The page has a title" },
    { id: "brand-new", passed: true, title: "A new audit" },
  ]);
  assert.deepEqual(googleChecks(undefined), []);
});

test("deeper checks: certificate, analytics, tap-to-call, local markup, images, duplicates at other addresses", () => {
  const day = 24 * 60 * 60 * 1000;
  const html = HTML.replace("<p>", '<p>Call 01204 534455. Unit 4, Bolton BL1 2AB. © 2011 Example. ').replace('<img src="a.jpg" alt="A"', '<img src="/img/slidebg1.jpg" alt="slidebg1"');
  const page = readPage(html, "https://example.com/");
  assert.deepEqual(page.phones, ["01204 534455"]);
  assert.equal(page.postcode, "BL1 2AB");
  assert.equal(page.copyrightYear, 2011);
  assert.deepEqual(page.analytics, []);
  const f = byId(
    auditFindings(
      fetched({ finalUrl: "https://example.com/", certificateExpires: new Date(Date.now() + 3 * day).toISOString() }),
      page,
      site({
        images: [
          { url: "https://example.com/img/slidebg1.jpg", status: 200, outcome: "ok", contentType: "image/jpeg", bytes: 2_400_000 },
          { url: "https://example.com/i.png", status: 404, outcome: "broken", contentType: "text/html", bytes: null },
        ],
        variants: [{ url: "https://example.com/index.htm", status: 200, outcome: "ok", redirected: false, finalUrl: "https://example.com/index.htm", canonical: null }],
      }),
    ),
  );
  assert.equal(f.certificate.severity, "fail");
  assert.equal(f.analytics.severity, "warn");
  assert.equal(f.analytics.weight, 0, "measurement is advice, not a ranking factor");
  assert.equal(f["tap-to-call"].severity, "warn");
  assert.equal(f["schema-local"].severity, "warn");
  assert.equal(f["copyright-year"].severity, "info");
  assert.equal(f["images-broken"].severity, "fail");
  assert.match(f["images-heavy"].evidence[0], /^2\.4 MB /);
  assert.equal(f["alt-quality"].severity, "warn", "alt that repeats the file name describes nothing");
  assert.equal(f["url-variants"].severity, "warn");

  const tidy = readPage(
    HTML.replace("</head>", '<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC123"></script></head>').replace("<p>", '<p><a href="tel:+441204534455">01204 534455</a> '),
    "https://example.com/",
  );
  const g = byId(
    auditFindings(
      fetched({ finalUrl: "https://example.com/", certificateExpires: new Date(Date.now() + 60 * day).toISOString() }),
      tidy,
      site({ variants: [{ url: "https://example.com/index.html", status: 200, outcome: "ok", redirected: true, finalUrl: "https://example.com/", canonical: null }] }),
    ),
  );
  assert.equal(g.certificate.severity, "pass");
  assert.equal(g.analytics.severity, "pass");
  assert.equal(g["tap-to-call"], undefined);
  assert.equal(g["url-variants"].severity, "pass");
  assert.deepEqual(readPage(HTML.replace("</head>", "<script>_gaq.push(['_setAccount', 'UA-12345-1']);</script></head>"), "https://example.com/").analytics, ["Universal Analytics"]);
});

test("scoring: the bare minimum earns nothing, and caps keep the label honest", async () => {
  const { scoreCap, averageScore, scoreLabel, MOBILE_CAP, SEVERAL_ISSUES_CAP, NOT_GOOD_CAP, NOT_EXCELLENT_CAP, MANY_PROBLEMS_CAP } = await import("../../src/lib/seo-audit/score.ts");
  const finding = (id, category, severity, weight = 4) => ({ id, category, severity, weight, title: "", detail: "" });
  const baseline = [finding("status", "indexing", "pass", 10), finding("noindex", "indexing", "pass", 10), finding("canonical", "indexing", "warn", 4)];
  assert.equal(categoryScores(baseline).find((c) => c.key === "indexing").score, 50, "passing the entry requirements adds no credit");

  const fast = [finding("lighthouse", "performance", "pass", 10), finding("title", "content", "pass", 10)];
  assert.equal(scoreCap(fast), null);
  const notMobile = [...fast, finding("viewport", "technical", "fail", 7)];
  assert.equal(scoreCap(notMobile).limit, MOBILE_CAP);
  assert.ok(overallScore(categoryScores(notMobile), notMobile) <= MOBILE_CAP, "a fast page that isn't set up for phones isn't good");

  const oneProblem = [...fast, finding("broken", "links", "fail", 7)];
  assert.equal(scoreCap(oneProblem).limit, NOT_GOOD_CAP, "one confirmed problem: not “Good”");
  const sixToImprove = [...fast, ...Array.from({ length: 6 }, (_, i) => finding(`s${i}`, "content", "warn"))];
  assert.equal(scoreCap(sixToImprove).limit, NOT_GOOD_CAP, "six things to improve: not “Good”");
  assert.equal(scoreCap([...fast, ...Array.from({ length: 3 }, (_, i) => finding(`f${i}`, "content", "warn"))]).limit, NOT_EXCELLENT_CAP, "three things to improve: “Good” at best");
  assert.equal(scoreCap([...fast, ...Array.from({ length: 2 }, (_, i) => finding(`g${i}`, "content", "warn"))]), null, "two small things can still be “Excellent”");
  assert.deepEqual([95, 94, 90, 89, 50, 49].map(scoreLabel), ["Excellent", "Good", "Good", "Needs work", "Needs work", "Poor"]);
  const three = [...fast, ...["a", "b", "c"].map((id) => finding(id, "links", "fail"))];
  assert.equal(scoreCap(three).limit, SEVERAL_ISSUES_CAP);
  const five = [...fast, ...["a", "b", "c", "d", "e"].map((id) => finding(id, "links", "fail"))];
  assert.equal(scoreCap(five).limit, MANY_PROBLEMS_CAP);
  const many = [...fast, ...Array.from({ length: 10 }, (_, i) => finding(`w${i}`, "content", "warn"))];
  assert.equal(scoreCap(many).limit, SEVERAL_ISSUES_CAP);
  const unscored = [...fast, ...Array.from({ length: 12 }, (_, i) => finding(`n${i}`, "social", "warn"))];
  assert.equal(scoreCap(unscored), null, "unscored categories never trigger a cap");
  assert.equal(averageScore(categoryScores(fast)), 100);
});

test("placeholder text includes the rest of the classic filler, not just “Lorem ipsum”", () => {
  const page = readPage(HTML.replace("<p>", "<p>Sed ut perspiciatis unde om nis natus error sit volup atem accusant dolorem que laudantium. "), "https://example.com/page");
  assert.deepEqual(page.placeholders, ["Sed ut perspiciatis"]);
  assert.deepEqual(readPage(HTML.replace("<p>", "<p>We fix doloremque-free boilers. "), "https://example.com/page").placeholders, [], "a word containing “lorem” is not filler");
});

test("calibration false alarms (37 UK small-business sites, 14 Dec 2026) stay fixed", () => {
  const html = HTML.replace(
    "<p>",
    `<img src="/media/Chief%20rentals%20van%20outside%20Bullring.png" alt="Chief rentals van outside Bullring">
     <img src="/img/treatments/orthodontics.jpg" alt="Orthodontics">
     <a href="#elementor-action%3Aaction%3Dpopup"><i class="icon"></i></a><a href="#"></a>
     <a href="https://www.facebook.com/example"><i class="fa fa-facebook"></i></a>
     <script src="/cdn-cgi/scripts/5c5dd728/cloudflare-static/email-decode.min.js"></script>
     <script src="/checkouts/internal/preloads.js"></script>
     <img src="/a/1.jpg" data-src="/a/1.jpg" class="lazyload" alt="One">
     <p>`,
  );
  const page = readPage(html, "https://example.com/page");
  const f = byId(
    auditFindings(
      fetched(),
      page,
      site({
        robots: { url: "x", status: 200, text: "User-agent: *\nDisallow: /cdn-cgi/\nDisallow: /checkouts/" },
        linkChecks: [{ url: "https://example.com/s/menu", status: 200, internal: true, outcome: "ok", redirected: true, finalUrl: "https://static1.squarespace.com/menu.pdf" }],
      }),
    ),
  );
  assert.equal(f["alt-quality"], undefined, "descriptive alt text that matches a descriptive file name is fine");
  assert.deepEqual(f["anchor-empty"].evidence, ["/icon"], "only real internal destinations: not # toggles, not social icons");
  assert.equal(f["robots-resources"], undefined, "Cloudflare and checkout scripts don't change what the page shows");
  assert.equal(f["internal-redirects"].severity, "pass", "a hop to a platform's file CDN isn't an internal redirect to fix");
  assert.ok(page.images.some((i) => i.lazy), "script lazy loading (data-src, .lazyload) counts");
  assert.equal(f.dimensions.weight, 0, "missing width/height is a note; Lighthouse measures the real layout shift");
});

test("local relevance and a way to get in touch: unscored advice that names the town from the postcode", () => {
  const local = (title, h1, address) =>
    byId(auditFindings(fetched({ finalUrl: "https://example.com/" }), readPage(HTML.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`).replace("<h1>Widgets</h1>", `<h1>${h1}</h1>`).replace("<p>", `<p>${address} `), "https://example.com/"), site()));
  const brandOnly = local("Pro Claim", "Loss Recovery", "Unit 2, Longton, Stoke-on-Trent ST3 1AB");
  assert.equal(brandOnly["local-title"].severity, "warn");
  assert.equal(brandOnly["local-title"].weight, 0, "advice, never a score: some businesses serve the whole country");
  assert.match(brandOnly["local-title"].detail, /Stoke-on-Trent/, "the post town comes from the postcode area");
  assert.equal(local("Boiler repairs in Chorley | IPAH", "Local experts", "Spendmore Lane, Coppull PR7 5BX")["local-title"], undefined, "“in <Place>” names a location");
  assert.equal(local("Car Hire Birmingham | Chief", "Car hire", "Western Road, Torquay TQ1 1AA")["local-title"], undefined, "a well-known UK city in the title counts");
  assert.equal(local("Arnold Electrical, your local electrician in Nottingham", "Arnold Electrical", "Church Street, Basford NG6 0GA")["local-title"], undefined);
  assert.equal(local("Stoke plumbing | Acme", "Plumbers", "Longton ST3 1AB")["local-title"], undefined, "the first part of Stoke-on-Trent counts");

  const silent = byId(auditFindings(fetched(), readPage("<!doctype html><html lang=en><head><title>Acme widgets for sale</title></head><body><h1>Acme</h1><p>We sell widgets.</p></body></html>", "https://example.com/page"), site()));
  assert.equal(silent["contact-path"].severity, "warn");
  assert.equal(silent["contact-path"].weight, 0);
  assert.equal(byId(auditFindings(fetched(), readPage(HTML.replace("<p>", '<p><a href="/contact-us">Get in touch</a> '), "https://example.com/page"), site()))["contact-path"], undefined);
});
