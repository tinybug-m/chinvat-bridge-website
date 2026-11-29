// Security hardening from the 27 Nov 2026 audit, for the pure modules: sign-in link limits, Windy Pup's
// shared limits and daily budget, bounded request bodies, chat link disclosure, the contact form's email
// rule and the portal's phone and website rules (which mirror the database's checks).
import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";

register("../../scripts/content/ts-resolve.mjs", import.meta.url);
const { signInLinkLimited, SIGN_IN_RECIPIENT_WINDOWS, SIGN_IN_RECIPIENT_TOTAL_WINDOWS } = await import("../../src/lib/sign-in-limits.ts");
const { chatBudget, dailyLimit, DEFAULT_DAILY_LIMIT } = await import("../../src/lib/windy-pop/budget.ts");
const { readBodyLimited } = await import("../../src/lib/read-body.ts");
const { parseInline, disclosedTarget } = await import("../../src/components/windy-pop/markdown.ts");
const { isEmail } = await import("../../src/components/home/contact/brief.ts");
const { isWebsiteShape, PHONE_PATTERN, profileSchema, customerDetailsSchema } = await import("../../src/lib/portal/validate.ts");

/** A limiter double: records calls, refuses the scopes listed. */
function fakeLimiter(refuse = []) {
  const calls = [];
  const fn = async (scope, key, windows) => {
    calls.push({ scope, key, windows });
    return refuse.includes(scope);
  };
  return { fn, calls };
}

test("sign-in links: a refused address never spends the recipient's allowance", async () => {
  const limiter = fakeLimiter(["magic-link"]);
  assert.equal(await signInLinkLimited(limiter.fn, "203.0.113.7", "Owner@Example.com"), true);
  assert.deepEqual(limiter.calls.map((c) => c.scope), ["magic-link"]);
});

test("sign-in links: an allowed address is followed by the recipient check, on the normalised address", async () => {
  const limiter = fakeLimiter([]);
  assert.equal(await signInLinkLimited(limiter.fn, "203.0.113.7", "  Owner@Example.com "), false);
  assert.deepEqual(limiter.calls.map((c) => [c.scope, c.key]), [
    ["magic-link", "203.0.113.7"],
    ["magic-link-recipient-from", "owner@example.com 203.0.113.7"],
    ["magic-link-recipient", "owner@example.com"],
  ]);
  assert.equal(await signInLinkLimited(fakeLimiter(["magic-link-recipient"]).fn, "a", "b@c.co"), true);
});

test("sign-in links: one address filling its window for a recipient does not lock the recipient out", async () => {
  // The attacker's address has used up its allowance for victim@: the victim, from their own address, is not affected.
  const limiter = { fn: async (scope, key) => scope === "magic-link-recipient-from" && key.endsWith(" 198.51.100.9") };
  assert.equal(await signInLinkLimited(limiter.fn, "198.51.100.9", "victim@example.com"), true);
  assert.equal(await signInLinkLimited(limiter.fn, "203.0.113.20", "victim@example.com"), false);
});

test("sign-in links: the shared recipient cap is looser than one address's and lasts an hour at most", () => {
  const strict = Math.min(...SIGN_IN_RECIPIENT_WINDOWS.map((w) => w.limit));
  assert.ok(SIGN_IN_RECIPIENT_TOTAL_WINDOWS.every((w) => w.limit > strict * 3 && w.windowSeconds <= 3600));
  assert.ok(Math.max(...SIGN_IN_RECIPIENT_WINDOWS.map((w) => w.windowSeconds)) <= 3600);
});

test("chat budget: per-address first; the global budget is only spent by requests that pass it", async () => {
  const refused = fakeLimiter(["windy-pop-chat"]);
  assert.deepEqual(await chatBudget(refused.fn, "203.0.113.7", {}), { ok: false, scope: "address", retryAfter: 60 });
  assert.deepEqual(refused.calls.map((c) => c.scope), ["windy-pop-chat"]);

  const passing = fakeLimiter([]);
  assert.deepEqual(await chatBudget(passing.fn, "2001:db8:0:0::/64", { WINDY_POP_DAILY_LIMIT: "250" }), { ok: true });
  assert.deepEqual(passing.calls.map((c) => [c.scope, c.key]), [["windy-pop-chat", "2001:db8:0:0::/64"], ["windy-pop-chat-global", "all"]]);
  assert.equal(passing.calls[1].windows[0].limit, 250);

  assert.deepEqual(await chatBudget(fakeLimiter(["windy-pop-chat-global"]).fn, "x", {}), { ok: false, scope: "global", retryAfter: 3600 });
});

test("chat budget: the daily limit falls back to the default for missing or nonsense values", () => {
  for (const v of [undefined, "", "abc", "0", "-5"]) assert.equal(dailyLimit({ WINDY_POP_DAILY_LIMIT: v }), DEFAULT_DAILY_LIMIT, String(v));
  assert.equal(dailyLimit({ WINDY_POP_DAILY_LIMIT: "99999999" }), 1_000_000);
});

const post = (body, headers = {}) => new Request("http://localhost/x", { method: "POST", body, headers, duplex: "half" });
function chunked(chunks) {
  let i = 0;
  let pulled = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (i < chunks.length) {
        pulled++;
        controller.enqueue(new TextEncoder().encode(chunks[i++]));
      } else controller.close();
    },
  });
  return { stream, pulled: () => pulled };
}

test("request bodies: read in full under the limit, in bytes not characters", async () => {
  assert.equal(await readBodyLimited(post('{"a":1}'), 100), '{"a":1}');
  assert.equal(await readBodyLimited(post("é".repeat(6)), 12), "é".repeat(6));
  assert.equal(await readBodyLimited(post("é".repeat(7)), 12), null);
});

test("request bodies: a declared length over the limit is refused before reading", async () => {
  assert.equal(await readBodyLimited(post("x", { "content-length": "999999" }), 100), null);
});

test("request bodies: a chunked body stops being read once it passes the limit", async () => {
  const body = chunked(Array.from({ length: 50 }, () => "x".repeat(1000)));
  assert.equal(await readBodyLimited(post(body.stream), 4500), null);
  assert.ok(body.pulled() <= 6, `read ${body.pulled()} chunks of 50`);
});

test("chat links: a named link to another site or an address shows its real target", () => {
  const [link] = parseInline("[Pay your invoice](https://evil.example/pay)").filter((n) => n.t === "link");
  assert.equal(link.href, "https://evil.example/pay");
  assert.deepEqual(link.c, [{ t: "text", v: "Pay your invoice" }, { t: "text", v: " (evil.example)" }]);
  const [mail] = parseInline("[email us](mailto:attacker@evil.example)").filter((n) => n.t === "link");
  assert.equal(mail.c.at(-1).v, " (attacker@evil.example)");
  // A malformed escape renders instead of throwing.
  assert.doesNotThrow(() => parseInline("[x](mailto:a%E0%A4%A@x.com)"));
});

test("chat links: links to this site keep their text alone", () => {
  for (const md of ["[pricing](/pricing)", "[pricing](https://www.chinvatbridge.com/pricing)"]) {
    const [link] = parseInline(md).filter((n) => n.t === "link");
    assert.deepEqual(link.c, [{ t: "text", v: "pricing" }], md);
  }
  assert.equal(disclosedTarget("/pricing"), null);
  assert.equal(disclosedTarget("https://CHINVATBRIDGE.com/x"), null);
});

test("contact email: exactly one plain address, never a list or a display-name form", () => {
  for (const ok of ["a@b.co", "first.last+tag@sub.example.co.uk", "o'neil@example.ie"]) assert.equal(isEmail(ok), true, ok);
  for (const bad of ["a,b@c.com", "a@b.com,c@d.com", '"x"@b.com', "<a@b.com>", "Name <a@b.com>", "a b@c.com", "a@b", "a..b@c.com", "a@b.com\r\nBcc: x@y.z", `${"a".repeat(250)}@b.co`]) {
    assert.equal(isEmail(bad), false, bad);
  }
});

test("portal website and phone: the same rules as the database checks", () => {
  for (const ok of ["example.com", "https://example.com/a?b=1", "http://x.co", "www.example.co.uk/path"]) assert.equal(isWebsiteShape(ok), true, ok);
  for (const bad of ["javascript:alert(1)", "JavaScript:x", "data:text/html,x", "example.com/ a", "a<b>.com", "x\\y.com", 'a"b.com', "mailto:a@b.c", "a\u0000b.com"]) {
    assert.equal(isWebsiteShape(bad), false, JSON.stringify(bad));
  }
  assert.ok(PHONE_PATTERN.test("+44 (0)20 7946 0000"));
  assert.ok(!PHONE_PATTERN.test("+44\n20"));
  assert.equal(profileSchema.safeParse({ website: "javascript:alert(1)" }).success, false);
  const admin = customerDetailsSchema.safeParse({ customerId: "00000000-0000-4000-8000-000000000000", status: "active", website: "data:x", phone: "123" });
  assert.equal(admin.success, false);
});
