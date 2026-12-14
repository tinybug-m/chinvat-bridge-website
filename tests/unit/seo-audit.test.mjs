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
