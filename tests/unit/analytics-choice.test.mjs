// The switch that turns Google Analytics off for a visitor.
import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, test } from "node:test";

register("../../scripts/content/ts-resolve.mjs", import.meta.url);
const { analyticsCookies, analyticsOff, onAnalyticsChange, setAnalyticsOff } = await import("../../src/lib/analytics-choice.ts");

const kept = new Map();
beforeEach(() => {
  kept.clear();
  globalThis.window = new EventTarget();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) };
});

test("off is kept, can be undone, and tells the page", () => {
  let calls = 0;
  const stop = onAnalyticsChange(() => calls++);
  assert.equal(analyticsOff(), false);
  assert.equal(setAnalyticsOff(true), true);
  assert.equal(analyticsOff(), true);
  setAnalyticsOff(false);
  assert.equal(analyticsOff(), false);
  assert.equal(calls, 2);
  stop();
});

test("a browser that refuses storage is reported, not hidden", () => {
  globalThis.localStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.equal(analyticsOff(), false);
  assert.equal(setAnalyticsOff(true), false);
});

test("only Google Analytics cookies are picked for removal", () => {
  assert.deepEqual(analyticsCookies("_ga=GA1.1.1; sb-auth=x; _ga_Z41BNRJHN4=GS2; _gallery=1; theme=dark"), ["_ga", "_ga_Z41BNRJHN4"]);
  assert.deepEqual(analyticsCookies(""), []);
});
