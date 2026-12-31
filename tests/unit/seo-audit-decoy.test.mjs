// Made-up reports for people probing websites: who gets one, and that an ordinary visitor never does.
import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../scripts/content/ts-resolve.mjs", import.meta.url);
const { ODD_ALLOWED, decoyAudit, looksOdd } = await import("../../src/lib/seo-audit/decoy.ts");
const { withPerformance } = await import("../../src/lib/seo-audit/report.ts");

test("addresses people really check are never odd", () => {
  for (const typed of [
    "example.com", "https://www.shop.com/products?page=2", "shop.com/?utm_source=news&gclid=EAIaIQobChMI8d7x9k2lmnop3", "shop.com/?srsltid=AfmBOoq1x2y3z4w5v6u7t8s9r0",
    "shop.com/product?variant=41230987654321", "shop.com/index.php?id=7", "shop.com/?p=123", "shop.com/robots.txt", "shop.com/sitemap.xml", "shop.com/what's-new", "shop.com/caf%C3%A9",
    "shop.com/blog/what-is-an-api", "shop.com/accounting", "shop.com/cartoons", "shop.com/restaurants", "shop.com/services/seo?lang=en&ref=home", "admin.shop.com", "login-shop.com/about",
  ]) assert.equal(looksOdd(typed), false, typed);
});

test("system addresses and symbols typed to break something are odd", () => {
  for (const typed of [
    "https://shop.com/graphql?query=%7B__schema%7D", "shop.com/rest/V1/products", "shop.com/checkout/cart/", "shop.com/customer/account/login/", "shop.com/checkout/cart/x9.js", "shop.com/.env", "shop.com/.git/config",
    "shop.com/wp-login.php", "shop.com/hardware?_k=VASY3V4ZJ47CX4H6PAF7PSH464", "shop.com/a?sbnwxrunv3pwuslwbnuycb4c24", "shop.com/?''''", "shop.com/?&&&&&&&", "shop.com/a?x=//////////", "shop.com/../../etc/passwd",
  ]) assert.equal(looksOdd(typed), true, typed);
  assert.ok(ODD_ALLOWED >= 2, "one or two slips still get a real audit");
});

test("a made-up report is complete, steady for the day, and never says the site is broken or insecure", () => {
  const scores = new Set();
  for (let i = 0; i < 60; i++) {
    const url = new URL(`https://${i % 2 ? "www." : ""}shop${i}.com/checkout/cart/`);
    const make = () => {
      const { report, performance } = decoyAudit(url, "2026-12-31");
      return withPerformance(report, performance);
    };
    const report = make();
    assert.equal(report.score, make().score);
    assert.ok(report.score >= 40 && report.score < 95, `${report.score}`);
    assert.deepEqual(report.findings.filter((f) => f.critical || f.doubt || (f.severity === "fail" && f.category !== "performance")).map((f) => f.id), []);
    assert.equal(report.requestedUrl, url.href);
    scores.add(report.score);
  }
  assert.ok(scores.size > 8, "results vary from page to page");
});
