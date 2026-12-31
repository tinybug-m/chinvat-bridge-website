import { expect, test, type Page } from "@playwright/test";
import { scoreReport, withPerformance } from "../../src/lib/seo-audit/report";
import type { AuditEvent, AuditReport, Blocked, Finding, PerformanceReport } from "../../src/lib/seo-audit/types";

// The SEO audit report as visitors read it. The API is answered here, so no site is audited and nothing
// is recorded; the scores come from the real scoring code. The rules themselves: tests/unit/seo-audit-scoring.

const URL_ = "https://example.com/";
const finding = (id: string, severity: Finding["severity"], title: string, over: Partial<Finding> = {}): Finding => ({ id, category: "content", severity, weight: 5, title, detail: "Detail.", ...over });
const BASE = [finding("title", "pass", "The page has a title"), finding("status", "pass", "The page answers 200 OK", { category: "indexing" })];
const FAST: PerformanceReport = { strategy: "mobile", scores: { performance: 98, accessibility: 95, bestPractices: 95, seo: 100 }, lab: [], field: null, opportunities: [], seoIssues: [], indexing: null };

async function show(page: Page, findings: Finding[], { performance = FAST as PerformanceReport | null, blocked }: { performance?: PerformanceReport | null; blocked?: Blocked } = {}) {
  const report: AuditReport = {
    requestedUrl: URL_,
    finalUrl: URL_,
    auditedAt: "2026-12-17T10:00:00Z",
    crawlers: [],
    facts: { finalUrl: URL_, status: 200, redirects: [], contentType: "text/html", title: "Example", description: null, canonical: null, robots: null, lang: "en", h1: [], headings: [], wordCount: 400, internalLinks: 1, externalLinks: 0, images: 0, imagesWithoutAlt: 0, structuredDataTypes: [], htmlBytes: 1000, transferBytes: 500, responseMs: 100, compression: "br", server: null },
    ...scoreReport([...BASE, ...findings], blocked),
    ...(blocked ? { blocked } : {}),
  };
  const events: AuditEvent[] = [
    { type: "report", report },
    { type: "stage", stage: "performance" },
    performance ? { type: "performance", performance, report: withPerformance(report, performance) } : { type: "performance-unavailable", reason: "It took too long." },
    { type: "done" },
  ];
  await page.route("**/api/seo-audit", (route) => route.fulfill({ contentType: "application/x-ndjson", body: events.map((e) => `${JSON.stringify(e)}\n`).join("") }));
  await page.goto("/tools/seo-audit");
  await page.getByLabel("Website address").fill("example.com");
  await page.getByRole("button", { name: "Run the audit" }).click();
  const article = page.getByRole("article", { name: "example.com" });
  await expect(article).toBeVisible();
  return article;
}

test("a clean page is Excellent, with no cap and nothing left unchecked", async ({ page }) => {
  const report = await show(page, []);
  await expect(report.getByText("Excellent", { exact: true })).toBeVisible();
  await expect(report.getByText(/Capped at/)).toHaveCount(0);
  await expect(report.getByText("What we couldn’t check")).toHaveCount(0);
});

test("a capped score says so and names the finding responsible", async ({ page }) => {
  const title = "The page tells Google not to index it (noindex)";
  const report = await show(page, [finding("noindex", "fail", title, { category: "indexing", critical: true })]);
  await expect(report.getByText("Poor", { exact: true })).toBeVisible();
  await expect(report.getByText("Capped at 40.").locator("..")).toContainText(`Found: “${title}”.`);
  await expect(report.getByText("1 problem", { exact: true })).toBeVisible();
});

test("an unconfirmed restriction withholds the label and is listed apart from problems", async ({ page }) => {
  const title = "robots.txt didn't answer in time";
  const report = await show(page, [finding("robots", "unverified", title, { category: "indexing", weight: 0, doubt: true })]);
  await expect(report.getByText("Indexing not confirmed", { exact: true })).toBeVisible();
  await expect(report.getByText("Excellent", { exact: true })).toHaveCount(0);
  const unchecked = report.getByRole("region", { name: "What we couldn’t check" });
  await expect(unchecked.getByText(title)).toBeVisible();
  await expect(report.getByRole("region", { name: "Nothing to fix in what we checked" })).toBeVisible();
});

test("without speed, or with the page itself unread, the report says it is partial", async ({ page }) => {
  const slow = await show(page, [], { performance: null });
  await expect(slow.getByText("Incomplete · speed not measured", { exact: true })).toBeVisible();

  await page.unroute("**/api/seo-audit");
  const blocked: Blocked = { kind: "refused", provider: "Cloudflare", status: 403, evidence: [] };
  const refused = await show(page, [finding("blocked", "unverified", "Cloudflare's bot protection refused our request (HTTP 403)", { category: "indexing", weight: 0 })], { blocked });
  await expect(refused.getByText("Partial score", { exact: true })).toBeVisible();
  await expect(refused.getByText(/Capped at 89/)).toBeVisible();
  for (const label of ["Good", "Excellent"]) await expect(refused.getByText(label, { exact: true })).toHaveCount(0);
});

test("a problem outside the score is marked as such", async ({ page }) => {
  const report = await show(page, [finding("og-image-live", "fail", "The share image (og:image) is missing (404)", { category: "social" })]);
  await expect(report.getByText("0 problems", { exact: true })).toBeVisible();
  await expect(report.getByText(/1 more not scored/)).toBeVisible();
  await expect(report.getByRole("region", { name: "What to fix" })).toContainText("Problem · not scored");
});

test("a page only Google could open leads with what Google found", async ({ page }) => {
  const blocked: Blocked = { kind: "challenge", provider: "Cloudflare", status: 403, evidence: [] };
  const seoChecks = [{ id: "meta-description", passed: false, title: "The page has no description for search results" }, { id: "document-title", passed: true, title: "The page has a title" }];
  const report = await show(page, [], { blocked, performance: { ...FAST, seoChecks } });
  const found = report.getByRole("region", { name: "What Google found on the page" });
  await expect(found.getByRole("listitem")).toHaveText([/no description.*Improve/, /has a title.*Passed/]);
  await expect(report.getByRole("heading", { name: "Bot protection kept our checker out" })).toHaveCount(0);
});

test("the progress panel keeps moving while the audit runs, and goes when it ends", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/seo-audit", async (route) => {
    await held;
    await route.fulfill({ contentType: "application/x-ndjson", body: `${JSON.stringify({ type: "error", code: "x", message: "Stopped." })}\n{"type":"done"}\n` });
  });
  await page.goto("/tools/seo-audit");
  await page.getByLabel("Website address").fill("https://www.example.com/page");
  await page.getByRole("button", { name: "Run the audit" }).click();
  const panel = page.locator("[data-audit-progress]");
  await expect(panel.getByText("Auditing example.com", { exact: true })).toBeInViewport();
  await expect(panel.getByRole("status")).toHaveText("Step 1 of 4: Opening the website");
  await expect(panel.getByText("0:02", { exact: true })).toBeVisible();
  release();
  await expect(panel).toHaveCount(0);
  await expect(page.getByText("Stopped.")).toBeVisible();
});

test("a page checked earlier shows its saved report, and stays on screen when checking again is refused", async ({ page }) => {
  await show(page, []);
  const report: AuditReport = {
    requestedUrl: URL_,
    finalUrl: URL_,
    auditedAt: "2026-12-17T10:00:00Z",
    crawlers: [],
    facts: { finalUrl: URL_, status: 200, redirects: [], contentType: "text/html", title: "Example", description: null, canonical: null, robots: null, lang: "en", h1: [], headings: [], wordCount: 400, internalLinks: 5, externalLinks: 1, images: 0, imagesWithoutAlt: 0, structuredDataTypes: [], htmlBytes: 1000, transferBytes: 500, responseMs: 100, compression: "br", server: null },
    ...scoreReport(BASE),
  };
  const events: AuditEvent[] = [
    { type: "saved", at: new Date(Date.now() - 3 * 3_600_000 - 60_000).toISOString() },
    { type: "report", report },
    { type: "performance", performance: FAST, report: withPerformance(report, FAST) },
    { type: "done" },
  ];
  const asked: unknown[] = [];
  await page.unroute("**/api/seo-audit");
  await page.route("**/api/seo-audit", (route) => {
    const body = route.request().postDataJSON() as { fresh?: boolean };
    asked.push(body);
    if (body.fresh) return route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "limited", message: "example.com has been checked again 3 times today." } }) });
    return route.fulfill({ contentType: "application/x-ndjson", body: events.map((e) => `${JSON.stringify(e)}\n`).join("") });
  });
  await page.getByRole("button", { name: "Run the audit" }).click();
  await expect(page.getByText("Checked 3 hours ago.")).toBeVisible();
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByText("example.com has been checked again 3 times today. This report was made 3 hours ago.")).toBeVisible();
  await expect(page.getByRole("article", { name: "example.com" })).toBeVisible();
  expect(asked).toEqual([{ url: "example.com" }, { url: "example.com", fresh: true }]);
});
