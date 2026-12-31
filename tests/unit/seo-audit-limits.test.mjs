// The SEO audit's limits: a website gets a few pages a day whoever asks, and no request carries a query
// string, so the tool can't be aimed at somebody else's site.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("../../scripts/content/ts-resolve.mjs", import.meta.url);
// fetch.ts is marked "server-only", a package that only exists inside the Next build.
register(`data:text/javascript,${encodeURIComponent('export const resolve = (s, c, next) => (s === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(s, c));')}`);
const { PAGES_PER_DAY, RECHECKS_PER_DAY, ago, overPageLimit, pageKey, siteOf } = await import("../../src/lib/seo-audit/limits.ts");
const { normaliseTarget } = await import("../../src/lib/seo-audit/url.ts");

const key = (typed) => pageKey(normaliseTarget(typed).url);

test("everything after a “?” is dropped from what a visitor types", () => {
  for (const typed of ["https://shop.com/cart/?''''''", "shop.com/cart/?&&&&", "shop.com/cart/?LZTBLGDT=//////#x", "shop.com/cart/?"]) {
    assert.equal(normaliseTarget(typed).url.href, "https://shop.com/cart/", typed);
  }
  assert.equal(normaliseTarget("https://shop.com/graphql?query={__schema{types}}").url.search, "");
});

test("a page has one name however it is typed", () => {
  for (const typed of ["shop.com/cart", "http://www.shop.com/cart/", "https://SHOP.com/cart//", "shop.com./cart?x=1"]) assert.equal(key(typed), "shop.com/cart", typed);
  assert.equal(key("www.shop.com"), "shop.com/");
  assert.notEqual(key("shop.com/a"), key("shop.com/b"));
  assert.equal(siteOf("WWW.Shop.com."), "shop.com");
});

test("a website gets its pages for the day, and those pages stay available", () => {
  const audited = ["shop.com/", "shop.com/a", "shop.com/a", "shop.com/b"];
  assert.equal(new Set(audited).size, PAGES_PER_DAY);
  assert.equal(overPageLimit("shop.com/c", audited), true);
  assert.equal(overPageLimit("shop.com/a", audited), false, "a page already audited is not a new one");
  assert.equal(overPageLimit("shop.com/c", audited.slice(0, 3)), false);
  assert.ok(PAGES_PER_DAY + RECHECKS_PER_DAY <= 6, "the checker's public page promises no more");
});

test("a report's age in words", () => {
  const now = Date.parse("2026-12-31T12:00:00Z");
  assert.deepEqual([0, 59, 60, 119 * 60, 3 * 3600 + 5].map((s) => ago(now - s * 1000, now)), ["just now", "just now", "1 minute ago", "1 hour ago", "3 hours ago"]);
});

test("no request is ever made to an address with a query string", async () => {
  const { fetchFollowing, fetchOnce } = await import("../../src/lib/seo-audit/fetch.ts");
  const options = { maxBytes: 10, timeoutMs: 50 };
  // Refused before anything is sent: these would otherwise fail as "dns" or "blocked".
  for (const href of ["https://shop.invalid/cart?x=1", "http://127.0.0.1/?q"]) {
    await assert.rejects(fetchOnce(new URL(href), options), { code: "query" });
    await assert.rejects(fetchFollowing(new URL(href), options), { code: "query" });
  }
});
