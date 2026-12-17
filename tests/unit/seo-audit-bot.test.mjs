import assert from "node:assert/strict";
import { createPrivateKey, createPublicKey, verify } from "node:crypto";
import { register } from "node:module";
import { test } from "node:test";

register("../../scripts/content/ts-resolve.mjs", import.meta.url);
const { Politeness } = await import("../../src/lib/seo-audit/politeness.ts");
const { crawlDelay, parseRobots } = await import("../../src/lib/seo-audit/robots.ts");
const { readBotKey, signDirectory, signRequest } = await import("../../src/lib/seo-audit/web-bot-auth.ts");

// RFC 9421's published Ed25519 test key (B.1.4), never used for anything real.
const jwk = { kty: "OKP", crv: "Ed25519", d: "n4Ni-HpISpVObnQMW0wOhCKROaIKqKtW_2ZYb2p9KcU", x: "JrQLj5P_89iXES9-vFgrIy29clF9CC_oPPsw3c5D0bs" };
const key = readBotKey(createPrivateKey({ key: jwk, format: "jwk" }).export({ format: "der", type: "pkcs8" }).toString("base64"));

test("a signed request matches the example Cloudflare publishes", () => {
  const nonce = "e8N7S2MFd/qrd6T2R3tdfAuuANngKI7LFtKYI/vowzk4lAZYadIX6wW25MwG7DCT9RUKAJ0qVkU0mEeLElW1qg==";
  assert.equal(key.keyid, "poqkLGiymh_W0uP6PZFw-dvez3QJT5SolqXBCW38r0U");
  const headers = signRequest(new URL("https://example.com/path?q=1"), "https://signature-agent.test", key, { created: 1735689600, expires: 1735693200, nonce });
  assert.equal(headers["Signature-Agent"], '"https://signature-agent.test"');
  assert.equal(headers.Signature, "sig1=:jdq0SqOwHdyHr9+r5jw3iYZH6aNGKijYp/EstF4RQTQdi5N5YYKrD+mCT1HA1nZDsi6nJKuHxUi/5Syp3rLWBA==:");
});

test("the key directory's signature verifies, and names its host", () => {
  const headers = signDirectory("www.example.com", key);
  const input = headers["Signature-Input"].slice("sig1=".length);
  assert.match(input, /^\("@authority";req\);created=\d+;.*tag="http-message-signatures-directory"$/);
  const check = (host) => verify(null, Buffer.from(`"@authority";req: ${host}\n"@signature-params": ${input}`), createPublicKey({ key: key.jwk, format: "jwk" }), Buffer.from(headers.Signature.slice(6, -1), "base64"));
  assert.ok(check("www.example.com"));
  assert.ok(!check("copycat.example"));
  assert.ok(!("d" in key.jwk), "the private part never reaches the directory");
});

test("no key, or a broken one, means no signature", () => {
  for (const value of [undefined, "", "nonsense"]) assert.equal(readBotKey(value), null);
});

const polite = (answer) => new Politeness(async () => (typeof answer === "string" && answer !== "unread" ? parseRobots(answer) : answer));
const PAGE = new URL("https://example.com/private/page");

test("our checker obeys robots.txt: its own group first, then everyone's", async () => {
  assert.equal(await polite("User-agent: *\nDisallow: /private").refusal(PAGE, "page"), "disallowed");
  assert.equal(await polite("User-agent: *\nDisallow: /\n\nUser-agent: ChinvatBridgeSEOAudit\nAllow: /").refusal(PAGE, "page"), null);
  assert.equal(await polite("User-agent: ChinvatBridgeSEOAudit\nDisallow: /").refusal(PAGE, "sample"), "disallowed");
  assert.equal(await polite("User-agent: Googlebot\nDisallow: /").refusal(PAGE, "page"), null);
  assert.equal(await polite(null).refusal(PAGE, "sample"), null);
});

test("an unreadable robots.txt leaves only the page itself; a 429 ends the visit", async () => {
  const unread = polite("unread");
  assert.equal(await unread.refusal(PAGE, "page"), null);
  assert.equal(await unread.refusal(PAGE, "sample"), "unread");
  const busy = polite(null);
  busy.answered(PAGE, 429);
  assert.equal(await busy.refusal(PAGE, "page"), "busy");
  assert.equal(await busy.refusal(new URL("https://other.example/"), "page"), null);
});

test("Crawl-delay spaces the sample and gives up past the deadline", async () => {
  const text = "User-agent: *\nCrawl-delay: 0.05";
  assert.equal(crawlDelay(parseRobots(text), "ChinvatBridgeSEOAudit"), 0.05);
  const p = polite(text);
  p.sampleUntil = performance.now() + 120;
  const started = performance.now();
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => p.refusal(PAGE, "sample")));
  assert.ok(performance.now() - started >= 95);
  assert.deepEqual(results, [null, null, "busy", "busy", "busy"]);
});
