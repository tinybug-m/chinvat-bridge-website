// The SEO audit's scoring rules, end to end and one by one: which evidence confirms that Google is kept
// out (and caps the score at 40), what stays a doubt, every cap at its threshold, one fault counted once,
// and the report's label and explanation. Findings come from the real checks wherever a page can make them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { register } from "node:module";

register("../../scripts/content/ts-resolve.mjs", import.meta.url);
const { detectBlock } = await import("../../src/lib/seo-audit/challenge.ts");
const { auditFindings } = await import("../../src/lib/seo-audit/checks.ts");
const { dateRange, expiry, googleDirectives, renderedIndexing } = await import("../../src/lib/seo-audit/directives.ts");
const { readPage } = await import("../../src/lib/seo-audit/page.ts");
const { scoreReport, withPerformance } = await import("../../src/lib/seo-audit/report.ts");
const { averageScore, categoryScores, listTitles, scoreCap, scoreLabel, verdict } = await import("../../src/lib/seo-audit/score.ts");
const { reportSummary } = await import("../../src/components/seo-audit/summary.ts");

const PAGE = "https://example.com/garden-design";
const NORMAL = readFileSync(new URL("./fixtures/seo-audit/normal.html", import.meta.url), "utf8").replace("WORDS", "Planting plans and garden builds. ".repeat(60));
const inHead = (tag) => NORMAL.replace("<head>", `<head>${tag}`);
const robotsMeta = (content, name = "robots") => inHead(`<meta name="${name}" content="${content}">`);

const link = { url: "https://example.com/about", status: 200, internal: true, outcome: "ok", redirected: false, finalUrl: "https://example.com/about" };
const SITE = {
  robots: { url: "https://example.com/robots.txt", status: 200, text: "User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml" },
  sitemap: { url: "https://example.com/sitemap.xml", status: 200, kind: "urlset", urlCount: 12, listsPage: true, source: "robots" },
  http: { status: 301, location: PAGE },
  twin: { host: "www.example.com", status: 301, finalUrl: "https://example.com/" },
  linkChecks: [link],
  missingPage: { url: "https://example.com/made-up", status: 404, finalUrl: "https://example.com/made-up" },
};
const PERF = {
  strategy: "mobile",
  scores: { performance: 97, accessibility: 95, bestPractices: 95, seo: 100 },
  lab: [],
  field: { scope: "url", overall: "good", metrics: [] },
  opportunities: [],
  seoIssues: [],
  indexing: null,
};

/** The report as the audit makes it: first without speed, then rescored with it (perf: null leaves it out). */
function audit({ html = NORMAL, isPage = true, status = 200, headers = {}, robotsHeaders, site = {}, perf = PERF } = {}) {
  const response = { "content-type": "text/html; charset=utf-8", "content-encoding": "br", ...headers };
  const blocked = detectBlock(status, response, "");
  const fetched = { requestedUrl: PAGE, finalUrl: PAGE, status, headers: response, ...(robotsHeaders ? { robotsHeaders } : {}), redirects: [], htmlBytes: 8000, transferBytes: 2400, truncated: false, ttfbMs: 180, blocked };
  const found = auditFindings(fetched, isPage && !blocked ? readPage(html, PAGE) : null, { ...SITE, ...site });
  const first = { finalUrl: PAGE, auditedAt: "2026-12-17T10:00:00Z", facts: {}, crawlers: [], ...scoreReport(found, blocked ?? undefined), ...(blocked ? { blocked } : {}) };
  const report = perf ? withPerformance(first, { ...PERF, ...perf }) : first;
  return { report, first, by: Object.fromEntries(report.findings.map((f) => [f.id, f])) };
}
const criticals = ({ report }) => report.findings.filter((f) => f.critical && f.severity === "fail").map((f) => f.id);
/** Confirmed critical on an otherwise excellent page: 40, only because of the cap, and the cap names the finding. */
function assertCapped(result, id) {
  assert.deepEqual(criticals(result), [id]);
  assert.ok(averageScore(result.report.categories) > 40, "the average alone would hide it");
  assert.equal(result.report.score, 40);
  assert.equal(result.report.capped.limit, 40);
  assert.deepEqual(result.report.capped.causes, [result.by[id].title]);
  assert.deepEqual(verdict(result.report), { label: "Poor", firm: true });
}
/** Not a confirmed indexing failure, but the page is never called Good or Excellent either. */
function assertDoubt(result, id, severity) {
  assert.deepEqual(criticals(result), []);
  assert.equal(result.by[id].severity, severity);
  assert.equal(result.by[id].doubt, true);
  assert.ok(result.report.score > 40);
  assert.equal(verdict(result.report).firm, false);
  assert.equal(verdict(result.report).label, "Indexing not confirmed");
  assert.ok(verdict(result.report).note.includes(result.by[id].title));
}

/* ---------- Indexing: confirmed ---------- */

test("a healthy page scores 100, uncapped, and is Excellent", () => {
  const { report } = audit();
  assert.equal(report.score, 100);
  assert.equal(report.capped, undefined);
  assert.deepEqual(verdict(report), { label: "Excellent", firm: true });
});

test("each confirmed indexing failure caps the score at 40 by itself", () => {
  assertCapped(audit({ html: robotsMeta("noindex") }), "noindex");
  assertCapped(audit({ html: robotsMeta("follow, NONE") }), "noindex");
  assertCapped(audit({ html: robotsMeta("noindex", "googlebot") }), "noindex");
  assertCapped(audit({ robotsHeaders: ["noindex"] }), "noindex");
  assertCapped(audit({ robotsHeaders: ["Googlebot: NoIndex"] }), "noindex");
  assertCapped(audit({ headers: { "x-robots-tag": "noindex" } }), "noindex");
  assertCapped(audit({ site: { robots: { url: "r", status: 200, text: "User-agent: Googlebot\nDisallow: /garden" } } }), "robots");
  for (const status of [204, 401, 404, 410, 500, 502]) assertCapped(audit({ status, perf: null }), "status");
  assertCapped(audit({ status: 404, isPage: false, headers: { "content-type": "application/json" }, perf: null }), "status");
});

test("X-Robots-Tag: a crawler's name covers the rest of its line and nothing beyond it", () => {
  const rules = (...lines) => [...googleDirectives([], lines).rules].sort();
  assert.deepEqual(rules("bingbot: noindex"), []);
  assert.deepEqual(rules("bingbot: nofollow, noindex"), [], "the bug: noindex after the comma was read as everyone's");
  assert.deepEqual(rules("otherbot: noindex, nofollow", "googlebot: nofollow"), ["nofollow"], "Google's own example");
  assert.deepEqual(rules("bingbot: nofollow", "noindex"), ["noindex"], "a second header line starts afresh");
  assert.deepEqual(rules("noindex, bingbot: nofollow"), ["noindex"], "directives before the name are for everyone");
  assert.deepEqual(rules("bingbot: noindex, googlebot: nofollow"), ["nofollow"]);
  assert.deepEqual(rules("googlebot: nofollow, bingbot: noindex"), ["nofollow"]);
  assert.deepEqual(rules("googlebot-news: noindex", "googlebot-image: noindex"), [], "not web search");
  assert.deepEqual(rules("*: noindex"), ["noindex"]);
  assert.deepEqual(rules("max-snippet: 20, max-image-preview:large"), ["max-image-preview:large", "max-snippet:20"], "values are not crawler names");
  assert.deepEqual(rules("bingbot: max-snippet:20, noindex"), []);
  assert.deepEqual(rules("", " , ", "noindex,"), ["noindex"]);
  assert.deepEqual([...googleDirectives(["bingbot: noindex"]).rules], ["bingbot:noindex"], "a meta tag's content names no crawler, so this is no rule at all");
});

test("a Bing-only noindex leaves Google's score alone", () => {
  for (const line of ["bingbot: noindex", "bingbot: nofollow, noindex", "bingbot: unavailable_after: 2020-01-01"]) {
    const { report, by } = audit({ robotsHeaders: [line] });
    assert.equal(by.noindex.severity, "pass", line);
    assert.equal(report.score, 100, line);
  }
  const both = audit({ robotsHeaders: ["bingbot: nofollow", "noindex"], headers: { "x-robots-tag": "bingbot: nofollow, noindex" } });
  assertCapped(both, "noindex");
});

/* ---------- unavailable_after ---------- */

test("unavailable_after dates: the formats Google names, time zones, and no guessing", () => {
  const at = (text) => new Date(dateRange(text).latest).toISOString();
  assert.equal(at("2010-06-25T15:00:00Z"), "2010-06-25T15:00:00.000Z");
  assert.equal(at("2010-06-25T15:00:00+02:00"), "2010-06-25T13:00:00.000Z");
  assert.equal(at("25 Jun 2010 15:00:00 PST"), "2010-06-25T23:00:00.000Z");
  assert.equal(at("Fri, 25 Jun 2010 15:00:00 GMT"), "2010-06-25T15:00:00.000Z");
  assert.equal(at("Friday, 25-Jun-10 15:00:00 UTC"), "2010-06-25T15:00:00.000Z");
  for (const bad of ["", "soon", "09/10/2020", "2020-13-01", "31 Jun 2020", "2020-02-30", "2020-01-01 25:00"]) assert.equal(dateRange(bad), null, bad);

  const now = Date.UTC(2026, 11, 17, 12);
  assert.equal(expiry("2026-12-15", now), "expired");
  assert.equal(expiry("2026-12-17", now), "unclear", "today, with no time given");
  assert.equal(expiry("2026-12-19", now), "future");
  assert.equal(expiry("2026-12-17T11:59:00Z", now), "expired");
  assert.equal(expiry("2026-12-17T12:01:00Z", now), "future");
  assert.equal(expiry("17 Dec 2026 11:00:00", now), "unclear", "an hour ago, or not, depending on the zone");
  assert.equal(expiry("17 Dec 2026 11:00:00 CET", now), "unclear", "a zone we don't know is not guessed");
  assert.equal(expiry("09/10/2020", now), "invalid");

  assert.deepEqual(googleDirectives([], ["unavailable_after: Fri, 25 Jun 2010 15:00:00 GMT, nofollow"]), { rules: new Set(["nofollow"]), unavailableAfter: ["Fri, 25 Jun 2010 15:00:00 GMT"] }, "the comma inside the date is part of it");
});

test("an expired unavailable_after caps the score; a future one is a note; an unreadable one is never a failure", () => {
  assertCapped(audit({ html: robotsMeta("unavailable_after: 2020-09-21") }), "unavailable-after");
  assertCapped(audit({ robotsHeaders: ["unavailable_after: 25 Jun 2010 15:00:00 PST"] }), "unavailable-after");
  assertCapped(audit({ robotsHeaders: ["googlebot: unavailable_after: Fri, 25 Jun 2010 15:00:00 GMT"] }), "unavailable-after");

  const future = audit({ html: robotsMeta("unavailable_after: 2099-01-01") });
  assert.equal(future.by["unavailable-after"].severity, "info");
  assert.equal(future.report.score, 100);
  assert.equal(verdict(future.report).label, "Excellent");

  assertDoubt(audit({ html: robotsMeta("unavailable_after: 09/10/2020") }), "unavailable-after", "warn");
  assertDoubt(audit({ html: robotsMeta(`unavailable_after: ${new Date().toISOString().slice(0, 10)}`) }), "unavailable-after", "warn");
});

/* ---------- noindex after rendering ---------- */

const lighthouse = (audit, over = {}) => ({ mainDocumentUrl: PAGE, audits: { "is-crawlable": audit }, ...over });
const metaItem = (content, name = "robots") => ({ source: { type: "node", snippet: `<meta name="${name}" content="${content}" />` } });

test("Lighthouse's is-crawlable audit: what it found, or no evidence at all", () => {
  assert.deepEqual(renderedIndexing(lighthouse({ score: 0, details: { items: [metaItem("noindex")] } })), { url: PAGE, meta: [{ name: "robots", content: "noindex" }], other: [] });
  assert.deepEqual(renderedIndexing(lighthouse({ score: 0, details: { items: [{ source: "x-robots-tag: noindex" }, { source: { type: "source-location", url: "https://example.com/robots.txt" } }] } })).other, ["x-robots-tag: noindex", "A rule in https://example.com/robots.txt"]);
  assert.equal(renderedIndexing(lighthouse({ score: 1 })), null);
  assert.equal(renderedIndexing(lighthouse({ score: 1, warnings: ["The following bot user agents are blocked from crawling: bingbot."] })), null, "Bing alone is not Google");
  assert.equal(renderedIndexing(lighthouse({ score: 1, warnings: ["The following bot user agents are blocked from crawling: Googlebot, bingbot."] })).other.length, 1);
  for (const none of [undefined, {}, lighthouse({ score: null }), lighthouse(undefined), lighthouse({ score: 0 }, { runtimeError: { code: "NO_FCP" } })]) assert.equal(renderedIndexing(none), undefined);
});

test("a noindex tag in the rendered page caps the score, reported once and apart from the page as served", () => {
  const result = audit({ perf: { scores: { ...PERF.scores, seo: 66 }, seoIssues: [{ id: "is-crawlable", title: "Page is blocked from indexing" }], indexing: { url: PAGE, meta: [{ name: "robots", content: "noindex" }], other: [] } } });
  assertCapped(result, "noindex-rendered");
  assert.equal(result.by.noindex.severity, "pass", "the page as served is still described as it was");
  assert.equal(result.by["lighthouse-seo"].severity, "info", "Lighthouse's own line about it is not a second fault");
  assert.equal(result.by["lighthouse-seo"].weight, 0);
  assertCapped(audit({ perf: { indexing: { url: `${PAGE}#top`, meta: [{ name: "googlebot", content: "unavailable_after: 2020-01-01" }], other: [] } } }), "noindex-rendered");
});

test("an unfinished, contradictory or different-address Lighthouse result is never a confirmed failure", () => {
  const meta = [{ name: "robots", content: "noindex" }];
  assert.equal(audit({ perf: { indexing: undefined } }).by["noindex-rendered"], undefined, "the audit didn't run: nothing to say");
  assert.equal(audit({ perf: { indexing: undefined } }).report.score, 100);
  assertDoubt(audit({ perf: { indexing: { url: "https://example.com/login", meta, other: [] } } }), "noindex-rendered", "unverified");
  assertDoubt(audit({ perf: { indexing: { url: null, meta, other: [] } } }), "noindex-rendered", "unverified");
  assertDoubt(audit({ perf: { indexing: { url: PAGE, meta: [], other: ["x-robots-tag: noindex"] } } }), "noindex-rendered", "unverified");
});

test("a noindex in the page as served isn't reported again from Lighthouse, and a passing Lighthouse doesn't clear it", () => {
  const meta = [{ name: "robots", content: "noindex" }];
  const twice = audit({ html: robotsMeta("noindex"), perf: { indexing: { url: PAGE, meta, other: [] }, seoIssues: [{ id: "is-crawlable", title: "Page is blocked from indexing" }] } });
  assertCapped(twice, "noindex");
  assert.equal(twice.by["noindex-rendered"], undefined);
  assertCapped(audit({ html: robotsMeta("noindex"), perf: { indexing: null } }), "noindex");
});

/* ---------- Doubts ---------- */

const NOT_FOUND = `<!doctype html><html lang="en"><head><title>Page not found | Example</title><meta name="viewport" content="width=device-width"><link rel="canonical" href="${PAGE}"></head><body><h1>Page not found</h1><p>${"Try the menu or go back to our homepage. ".repeat(20)}</p><a href="/about">About us</a></body></html>`;
const shell = { url: "https://example.com/made-up", status: 200, finalUrl: "https://example.com/made-up", title: "Page not found | Example", h1: "Page not found" };
const other = { url: "https://example.com/about", title: "About us", description: null, h1: "About", canonical: null, noindex: false };

test("a suspected soft 404 stays a warning; proof needs the site's own not-found page and a page that differs", () => {
  const said = (missingPage, pages) => audit({ html: NOT_FOUND, site: { missingPage, pages } });
  const suspected = (missingPage, pages) => {
    const result = said(missingPage, pages);
    assert.deepEqual(criticals(result), []);
    assert.equal(result.by["soft-404"].severity, "warn");
    assert.equal(result.by["soft-404"].doubt, true);
  };
  suspected(SITE.missingPage, [other]);
  suspected(null, [other]);
  suspected({ ...shell, title: "Welcome", h1: "Example" }, [other]);
  suspected(shell, []);
  suspected(shell, [{ ...other, title: shell.title, h1: shell.h1 }]);
  assert.deepEqual(criticals(said(shell, [other])), ["soft-404"]);
  assert.equal(said(shell, [other]).report.score, 40);

  const article = NORMAL.replace("<title>", "<title>Fixing 404 not found errors: ").replace(/(Planting plans and garden builds\. )+/, "How to fix a page that is missing. ".repeat(20));
  assertDoubt(audit({ html: article }), "soft-404", "warn");
  assert.equal(audit({ html: article }).by["soft-404"].weight, 0, "wording alone moves no score");
  assert.equal(audit({ html: NORMAL.replace("<title>", "<title>404 errors explained: ") }).by["soft-404"].severity, "warn");
});

test("a canonical naming another page is never critical, whatever the other page answers", () => {
  const html = NORMAL.replace(`rel="canonical" href="${PAGE}"`, 'rel="canonical" href="https://example.com/services"');
  const target = { url: "https://example.com/services", status: 200, outcome: "ok", redirected: false, noindex: false };
  assertDoubt(audit({ html, site: { canonicalTarget: target } }), "canonical", "warn");
  assert.match(audit({ html, site: { canonicalTarget: target } }).by.canonical.detail, /strong hint.*makes its own choice/);
  const broken = audit({ html, site: { canonicalTarget: { ...target, status: 404, outcome: "broken" } } });
  assert.deepEqual(criticals(broken), []);
  assert.equal(broken.by.canonical.doubt, undefined, "Google ignores a canonical to a missing page");
  assert.equal(broken.report.score, 89, "the broken target is a confirmed problem, not an indexing failure");
  const slash = audit({ html: NORMAL.replace(`rel="canonical" href="${PAGE}"`, `rel="canonical" href="${PAGE}/"`) });
  assert.equal(slash.by.canonical.doubt, undefined, "a trailing slash is the same page");
});

test("our checker being refused says nothing about Googlebot: unverified, partial, never Good", () => {
  for (const [status, headers] of [[403, {}], [429, {}], [503, { "retry-after": "60" }], [403, { "cf-mitigated": "challenge" }]]) {
    const result = audit({ status, headers });
    assert.deepEqual(criticals(result), []);
    assert.ok(!result.report.findings.some((f) => f.severity === "fail"));
    assert.equal(result.by.blocked.severity, "unverified");
    assert.equal(result.first.score, null, "nothing to score before Google's speed data");
    assert.equal(result.report.score, 89);
    assert.match(result.report.capped.reason, /couldn't read the page itself/);
    assert.equal(verdict(result.report).label, "Partial score");
    assert.equal(verdict(result.report).firm, false);
  }
  const robots = { url: "r", status: 200, text: "User-agent: *\nDisallow: /" };
  assert.equal(audit({ status: 403, site: { robots } }).report.score, 40, "a robots.txt block is confirmed either way");
  const rendered = audit({ status: 403, perf: { indexing: { url: PAGE, meta: [{ name: "robots", content: "noindex" }], other: [] } } });
  assert.equal(rendered.report.score, 40, "Google's test got in and read the page's own noindex");
});

test("robots.txt we can't read, or that answers 5xx, isn't proof that Google is kept out", () => {
  for (const robots of [{ url: "r", status: null, text: null }, { url: "r", status: 429, text: null }, { url: "r", status: 403, text: null, blocked: true }, { url: "r", status: 302, text: null }]) assertDoubt(audit({ site: { robots } }), "robots", "unverified");
  const failing = audit({ site: { robots: { url: "r", status: 500, text: null } } });
  assert.deepEqual(criticals(failing), []);
  assert.equal(failing.by.robots.severity, "fail", "still a confirmed fault");
  assert.equal(failing.report.score, 89);
});

test("a file that isn't a web page gets no score rather than a failure", () => {
  const pdf = audit({ isPage: false, headers: { "content-type": "application/pdf" }, perf: null });
  assert.deepEqual(criticals(pdf), []);
  assert.equal(pdf.by["content-type"].severity, "unverified");
  assert.equal(pdf.report.score, null);
  assert.equal(verdict(pdf.report).label, "No score");
});

/* ---------- Caps ---------- */

const finding = (id, severity, over = {}) => ({ id, category: "content", severity, weight: 1, title: `Finding ${id}`, detail: "", ...over });
const many = (n, severity, prefix = severity) => Array.from({ length: n }, (_, i) => finding(`${prefix}${i}`, severity));
/** A page so good that only caps can lower it. */
const GREAT = [finding("title", "pass", { weight: 10_000 }), finding("lighthouse", "pass", { category: "performance", weight: 10_000 })];
const scoreOf = (...findings) => scoreReport([...GREAT, ...findings.flat()]);

test("every cap at its threshold: one fewer escapes it, one more doesn't", () => {
  const problems = { 0: 100, 1: 89, 2: 89, 3: 74, 4: 74, 5: 59, 6: 59 };
  for (const [n, score] of Object.entries(problems)) assert.equal(scoreOf(many(Number(n), "fail")).score, score, `${n} problems`);
  const recommendations = { 0: 100, 2: 100, 3: 94, 5: 94, 6: 89, 9: 89, 10: 74, 11: 74 };
  for (const [n, score] of Object.entries(recommendations)) assert.equal(scoreOf(many(Number(n), "warn")).score, score, `${n} recommendations`);

  assert.equal(scoreOf(finding("viewport", "fail")).score, 60);
  assert.equal(scoreOf(finding("viewport", "warn")).score, 100);
  assert.equal(scoreOf(finding("words", "warn")).score, 74);
  assert.equal(scoreOf(finding("words", "info", { weight: 0 })).score, 100);
  assert.equal(scoreOf(finding("x", "fail", { critical: true })).score, 40);

  for (const [performance, limit] of [[49, 70], [50, 94], [89, 94], [90, 100]]) assert.ok(audit({ perf: { scores: { ...PERF.scores, performance } } }).report.score <= limit, `Lighthouse ${performance}`);
  assert.equal(audit({ perf: { scores: { ...PERF.scores, performance: 49 } } }).report.capped.limit, 70);
  assert.equal(audit({ perf: { scores: { ...PERF.scores, performance: 50 } } }).report.capped, undefined);
  assert.equal(audit({ perf: { field: { ...PERF.field, overall: "poor" } } }).report.score, 70);
  assert.equal(audit({ perf: { field: { ...PERF.field, overall: null } } }).by.cwv.severity, "unverified", "no overall rating is not a fail");
});

test("labels change exactly at 50, 90 and 95", () => {
  assert.deepEqual([49, 50, 89, 90, 94, 95].map(scoreLabel), ["Poor", "Needs work", "Needs work", "Good", "Good", "Excellent"]);
});

test("the strictest of several caps wins, in any order, and caps that tie are explained together", () => {
  const critical = finding("noindex", "fail", { critical: true });
  const viewport = finding("viewport", "fail");
  const slow = finding("cwv", "fail", { category: "performance" });
  const all = [critical, viewport, slow, ...many(10, "warn"), ...many(5, "fail")];
  assert.equal(scoreOf(all).score, 40);
  assert.equal(scoreOf([...all].reverse()).score, 40);
  assert.deepEqual(scoreOf(all).capped.causes, [critical.title]);
  assert.equal(scoreOf(all.slice(1)).score, 59);
  assert.equal(scoreOf(viewport, slow).score, 60);
  assert.equal(scoreOf(slow, many(10, "warn")).score, 70);
  const tie = scoreOf(many(3, "fail"), many(10, "warn")).capped;
  assert.equal(tie.limit, 74);
  assert.match(tie.reason, /3 separate confirmed problems.*10 separate things to improve/);
  assert.equal(tie.causes.length, 13);
});

test("a cap is explained only when it set the score", () => {
  const poor = scoreReport([finding("a", "fail", { weight: 10 }), finding("b", "pass"), finding("noindex", "fail", { critical: true })]);
  assert.ok(poor.score < 40);
  assert.equal(poor.capped, undefined);
  for (let n = 0; n <= 12; n++) {
    const report = scoreOf(many(n, "fail"), many(12 - n, "warn"));
    const average = averageScore(report.categories);
    assert.equal(report.score, report.capped ? report.capped.limit : average);
    assert.ok(!report.capped || (average > report.capped.limit && report.capped.causes.length > 0));
  }
});

test("one fault counts once: repeated findings, speed seen twice, one canonical in three checks", () => {
  const once = scoreReport([...GREAT, finding("a", "fail"), finding("a", "fail"), finding("a", "warn")]);
  assert.equal(once.findings.filter((f) => f.id === "a").length, 1);
  assert.equal(once.findings.find((f) => f.id === "a").severity, "fail");
  assert.deepEqual(once.categories, scoreReport([...GREAT, finding("a", "fail")]).categories);

  const speed = [finding("lighthouse", "fail", { category: "performance" }), finding("cwv", "fail", { category: "performance" })];
  assert.equal(scoreCap([...speed, ...many(3, "fail")]).limit, 70, "four faults, not five");
  assert.equal(scoreCap([...speed, ...many(4, "fail")]).limit, 59);
  const canonical = ["canonical", "canonical-https", "canonical-target"].map((id) => finding(id, "warn", { category: "indexing" }));
  assert.equal(scoreCap(canonical), null, "one recommendation, not three");
  assert.equal(scoreCap([...canonical, ...many(2, "warn")]).limit, 94);
  assert.equal(scoreCap([finding("canonical", "warn"), finding("canonical-target", "fail"), ...many(2, "warn")]).limit, 89, "a fault with a problem in it is one problem and no recommendation");
});

test("Lighthouse SEO checks that repeat our findings are left out; new ones still count", () => {
  const html = NORMAL.replace(/<meta name="description"[^>]*>/, "");
  const description = { id: "meta-description", title: "Document does not have a meta description" };
  const anchors = { id: "crawlable-anchors", title: "Links are not crawlable" };
  const scores = { ...PERF.scores, seo: 85 };
  const repeated = audit({ html, perf: { scores, seoIssues: [description] } });
  assert.equal(repeated.by["lighthouse-seo"].severity, "info");
  const mixed = audit({ html, perf: { scores, seoIssues: [description, anchors] } });
  assert.equal(mixed.by["lighthouse-seo"].severity, "warn");
  assert.deepEqual(mixed.by["lighthouse-seo"].evidence, [anchors.title]);
  const unseen = audit({ perf: { scores, seoIssues: [description] } });
  assert.equal(unseen.by["lighthouse-seo"].severity, "warn", "we passed it, Lighthouse didn't: that is news");
});

test("only scored problems and recommendations count; unverified, notes and unscored ones don't", () => {
  const quiet = [...many(12, "unverified"), ...many(12, "info"), ...many(12, "pass")];
  assert.equal(scoreOf(quiet).score, 100);
  assert.equal(scoreCap(quiet), null);
  const unscored = Array.from({ length: 12 }, (_, i) => [finding(`s${i}`, "fail", { category: "social" }), finding(`z${i}`, "warn", { weight: 0 })]).flat();
  assert.equal(scoreCap(unscored), null);
  assert.equal(scoreCap([...quiet, ...unscored, ...many(3, "fail")]).limit, 74);
  const doubts = [finding("d", "warn", { doubt: true })];
  assert.equal(scoreCap(doubts), null, "a doubt never caps");
});

test("the first score and the rescored one follow the same rules", () => {
  for (const options of [{}, { html: robotsMeta("noindex") }, { html: NORMAL.replace(/<meta name="viewport"[^>]*>/, "") }, { site: { http: { status: 200, location: null } } }]) {
    const { report, first } = audit(options);
    const again = withPerformance(report, PERF);
    assert.deepEqual([again.score, again.capped, again.findings], [report.score, report.capped, report.findings], "rescoring twice changes nothing");
    assert.deepEqual(report.capped, first.capped, "good speed neither lifts nor adds a cap");
    assert.deepEqual(report.categories, categoryScores(report.findings));
  }
  const slow = withPerformance(audit().report, { ...PERF, scores: { ...PERF.scores, performance: 20 } });
  assert.equal(slow.score, 70);
  assert.equal(withPerformance(slow, PERF).capped, undefined, "an earlier cap doesn't linger");
  assert.equal(withPerformance(slow, PERF).score, 100);
});

test("no mix of findings lets a confirmed critical failure past 40, or any scored problem to 90", () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const categories = ["indexing", "content", "technical", "performance", "links", "images", "structured", "social", "access"];
  const severities = ["pass", "pass", "pass", "warn", "fail", "info", "unverified"];
  for (let i = 0; i < 5000; i++) {
    const rest = Array.from({ length: random(30) }, (_, n) => finding(`r${n}`, severities[random(7)], { category: categories[random(9)], weight: random(11) }));
    const blocked = i % 2 ? { kind: "refused", provider: null, status: 403, evidence: [] } : undefined;
    assert.ok((scoreReport([...rest, finding("noindex", "fail", { category: "indexing", critical: true, weight: 10 })], blocked).score ?? 0) <= 40);
    assert.ok((scoreReport([...rest, finding("p", "fail", { category: categories[random(7)] })], blocked).score ?? 0) < 90);
  }
});

/* ---------- What the report says ---------- */

test("Good and Excellent are withheld when speed wasn't measured", () => {
  const { report } = audit({ perf: null });
  assert.equal(report.score, 100);
  assert.equal(verdict(report).firm, false);
  assert.match(verdict(report).label, /Incomplete/);
});

test("the copied summary names the cap's cause, and never calls an incomplete audit Good", () => {
  const capped = reportSummary(audit({ html: robotsMeta("noindex") }).report, "https://x.test");
  assert.match(capped, /Score: 40\/100 \(Poor\)/);
  assert.match(capped, /Capped at 40: .*Found: “The page tells Google not to index it \(noindex\)”/);
  assert.match(reportSummary(audit({ perf: null }).report, "x"), /Score: 100\/100 \(Incomplete/);
  const unread = reportSummary(audit({ site: { robots: { url: "r", status: null, text: null } } }).report, "x");
  assert.match(unread, /Score: 100\/100 \(Indexing not confirmed\)/);
  assert.match(unread, /Not checked:\n- robots\.txt didn't answer in time/);
  assert.match(reportSummary(audit({ status: 403 }).report, "x"), /Partial score: 89\/100/);
  for (const report of [audit({ perf: null }).report, audit({ status: 403 }).report]) assert.doesNotMatch(reportSummary(report, "x"), /Good\)|Excellent\)/);
});

test("finding titles read as one phrase", () => {
  assert.equal(listTitles(["A"]), "“A”");
  assert.equal(listTitles(["A", "B"]), "“A” and “B”");
  assert.equal(listTitles(["A", "B", "C", "D", "E"]), "“A”, “B”, “C” and 2 more");
});
