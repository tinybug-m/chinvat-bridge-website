// A website that can't be found, or whose robots.txt fails: what the visitor is told, and that the page is still tried.
import assert from "node:assert/strict";
import dns from "node:dns";
import { register, syncBuiltinESMExports } from "node:module";
import { after, test } from "node:test";

register("../../scripts/content/ts-resolve.mjs", import.meta.url);
// run.ts is marked "server-only", a package that only exists inside the Next build.
register(`data:text/javascript,${encodeURIComponent('export const resolve = (s, c, next) => (s === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(s, c));')}`);

const realLookup = dns.lookup;
let code = "ENOTFOUND";
let lookups = 0;
dns.lookup = (hostname, options, callback) => {
  lookups++;
  process.nextTick(callback, Object.assign(new Error(`getaddrinfo ${code} ${hostname}`), { code, syscall: "getaddrinfo", hostname }));
};
syncBuiltinESMExports();
after(() => {
  dns.lookup = realLookup;
  syncBuiltinESMExports();
});
const { runAudit } = await import("../../src/lib/seo-audit/run.ts");
const audit = () => runAudit(new URL("https://no-such-shop.com/"), () => {});

test("a missing domain is reported as missing", async () => {
  code = "ENOTFOUND";
  await assert.rejects(audit(), { code: "dns", message: "The domain no-such-shop.com could not be found." });
});

test("a lookup that fails any other way still tries the page after robots.txt, and asks to check the spelling", async () => {
  for (code of ["EBUSY", "EAI_AGAIN"]) {
    lookups = 0;
    await assert.rejects(audit(), (error) => error.code === "network" && /couldn’t find the domain no-such-shop\.com\. Check the spelling/.test(error.message));
    assert.equal(lookups, 2, "robots.txt, then the page itself");
  }
});
