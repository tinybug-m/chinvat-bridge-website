// Pure portal helpers (src/lib/portal/format.ts, validate.ts): labels, money, links, form validation.
import assert from "node:assert/strict";
import { test } from "node:test";
import { register } from "node:module";

// validate.ts imports format.ts extensionless (bundler resolution); the repo's resolver maps it.
register("../../scripts/content/ts-resolve.mjs", import.meta.url);
const { formatRelative, priceFromLabel, progressLabels, renewalLine, safeHttpsUrl, websiteHref, initials, formatMinorUnits } = await import(
  "../../src/lib/portal/format.ts"
);
const { customerDetailsSchema, formFields, messageSchema, profileSchema, progressSchema, updateSchema } = await import("../../src/lib/portal/validate.ts");

const ID = "6f1c1f1e-8d0b-4c55-9d3a-2a5c8f0e4b11";

test("progress labels are derived from the steps and clamped", () => {
  assert.deepEqual(progressLabels(15, 6), { total: 15, completed: 6, percent: 40, statusLabel: "6 / 15 completed", percentLabel: "40% complete" });
  assert.equal(progressLabels(4, 9).percentLabel, "Complete");
  assert.equal(progressLabels(0, -3).statusLabel, "0 / 1 completed");
  assert.equal(progressLabels(Number.NaN, Number.NaN).total, 1);
});

test("plan prices parse from their labels", () => {
  assert.equal(priceFromLabel("£299"), 299);
  assert.equal(priceFromLabel("£1,299/month"), 1299);
  assert.equal(priceFromLabel("From £49.50"), 49.5);
  assert.equal(priceFromLabel("Custom"), null);
  assert.equal(priceFromLabel(null), null);
});

test("renewal line prefers Stripe's reading", () => {
  assert.equal(renewalLine({ status: "active", currentPeriodEnd: "2026-12-01T00:00:00Z", cancelAtPeriodEnd: false, manual: "1st" }), "Renews 1 December 2026");
  assert.equal(renewalLine({ status: "active", currentPeriodEnd: "2026-12-01T00:00:00Z", cancelAtPeriodEnd: true, manual: null }), "Ends 1 December 2026");
  assert.equal(renewalLine({ status: "active", currentPeriodEnd: null, cancelAtPeriodEnd: null, manual: "1st of each month" }), "1st of each month");
  assert.equal(renewalLine({ status: "cancelled", currentPeriodEnd: "2026-12-01T00:00:00Z", cancelAtPeriodEnd: false, manual: null }), "Subscription ended");
});

test("only https links survive", () => {
  assert.equal(safeHttpsUrl("https://example.com/report"), "https://example.com/report");
  for (const bad of ["javascript:alert(1)", "http://example.com", "data:text/html,x", "https://localhost", "not a url", ""]) {
    assert.equal(safeHttpsUrl(bad), null, bad);
  }
  assert.equal(websiteHref("example.co.uk"), "https://example.co.uk/");
  assert.equal(websiteHref("http://example.com"), "https://example.com/");
  assert.equal(websiteHref("javascript:alert(1)"), null);
});

test("relative times and small formatters", () => {
  const now = Date.parse("2026-11-25T12:00:00Z");
  assert.equal(formatRelative("2026-11-25T11:59:30Z", now), "just now");
  assert.equal(formatRelative("2026-11-25T11:00:00Z", now), "1 hour ago");
  assert.equal(formatRelative("2026-11-22T12:00:00Z", now), "3 days ago");
  assert.equal(formatRelative("2026-01-02T12:00:00Z", now), "2 January 2026");
  assert.equal(initials("Ada Lovelace King"), "AL");
  assert.equal(initials(""), "?");
  assert.equal(formatMinorUnits(49900, "gbp"), "£499.00");
});

test("message validation trims and bounds", () => {
  assert.equal(messageSchema.safeParse({ body: "   " }).success, false);
  assert.equal(messageSchema.safeParse({ body: "x".repeat(5001) }).success, false);
  assert.equal(messageSchema.parse({ body: "  hi  " }).body, "hi");
});

test("profile validation nulls empty fields and checks phones", () => {
  assert.deepEqual(profileSchema.parse({ fullName: " Ada ", companyName: "", phone: "", website: "" }), { fullName: "Ada", companyName: null, phone: null, website: null });
  assert.equal(profileSchema.safeParse({ phone: "call me maybe" }).success, false);
  assert.equal(profileSchema.safeParse({ phone: "+44 (0)20 7946 0000" }).success, true);
});

test("admin forms reject bad ids, statuses, steps and links", () => {
  assert.equal(customerDetailsSchema.safeParse({ customerId: "1 or 1=1", status: "active" }).success, false);
  assert.equal(customerDetailsSchema.safeParse({ customerId: ID, status: "vip" }).success, false);
  assert.equal(progressSchema.safeParse({ customerId: ID, label: "Assets", totalSteps: "5", completedSteps: "6" }).success, false);
  const ok = progressSchema.parse({ id: "", customerId: ID, label: "Assets", totalSteps: "5", completedSteps: "2", sortOrder: "" });
  assert.equal(ok.id, undefined);
  assert.equal(ok.totalSteps, 5);
  assert.equal(updateSchema.safeParse({ customerId: ID, title: "t", body: "b", kind: "update", linkUrl: "javascript:alert(1)" }).success, false);
  const update = updateSchema.parse({ customerId: ID, title: "t", body: "b", kind: "report", linkUrl: "", notify: "on" });
  assert.equal(update.linkUrl, null);
  assert.equal(update.notify, true);
});

test("formFields ignores files", () => {
  const data = new FormData();
  data.set("a", "1");
  data.set("f", new Blob(["x"]), "f.txt");
  assert.deepEqual(formFields(data), { a: "1" });
});
