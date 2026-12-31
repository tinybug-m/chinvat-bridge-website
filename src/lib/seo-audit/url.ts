import { BlockList, isIP } from "node:net";

/*
 * Which URLs the audit may fetch. The tool fetches addresses a visitor types, from our servers, so
 * it must never reach anything private: loopback, the cloud metadata service, the local network, or
 * any reserved range. normaliseTarget checks what the visitor typed; isPublicAddress checks every
 * address a hostname resolves to, at connection time (src/lib/seo-audit/fetch.ts), so a DNS answer
 * that changes between the check and the connection (rebinding) cannot slip through.
 * Pure (Node built-ins only) so tests run it directly.
 */

const BLOCKED = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  BLOCKED.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["::", 96], // IPv4-compatible (deprecated)
  ["100::", 64], // discard
  ["2001::", 32], // Teredo
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link local
  ["fec0::", 10], // site local (deprecated)
  ["ff00::", 8], // multicast
] as const) {
  BLOCKED.addSubnet(net, prefix, "ipv6");
}

/** The IPv4 address embedded in an IPv4-mapped (::ffff:a.b.c.d) or NAT64 (64:ff9b::/96) address. */
function embeddedIpv4(address: string): string | null {
  const lower = address.toLowerCase();
  const dotted = /^(?:::ffff:(?:0:)?|64:ff9b::)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(lower);
  if (dotted) return dotted[1];
  const hex = /^(?:::ffff:(?:0:)?|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lower);
  if (hex) {
    const high = parseInt(hex[1], 16);
    const low = parseInt(hex[2], 16);
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }
  return null;
}

/** True only for an address on the public internet. */
export function isPublicAddress(address: string): boolean {
  const bare = address.replace(/^\[|\]$/g, "").split("%")[0];
  const family = isIP(bare);
  if (family === 4) return !BLOCKED.check(bare, "ipv4");
  if (family === 6) {
    const v4 = embeddedIpv4(bare);
    if (v4) return isPublicAddress(v4);
    if (/^::ffff:/i.test(bare) || /^64:ff9b::/i.test(bare)) return false;
    return !BLOCKED.check(bare, "ipv6");
  }
  return false;
}

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".lan", ".home", ".corp", ".arpa", ".test", ".invalid", ".example"];

export type TargetResult = { ok: true; url: URL } | { ok: false; reason: string };

/**
 * The visitor's input as a fetchable URL: https:// is assumed when no scheme is given, and only
 * public web addresses on the standard ports pass. Everything after a "?" is dropped: the checker never
 * sends a query string (fetch.ts). The reason is shown to the visitor.
 */
export function normaliseTarget(input: unknown): TargetResult {
  if (typeof input !== "string") return { ok: false, reason: "Enter a web address to audit." };
  let text = input.trim();
  if (!text) return { ok: false, reason: "Enter a web address to audit." };
  if (text.length > 2048) return { ok: false, reason: "That address is too long." };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text.replace(/^\/+/, "")}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, reason: "That doesn’t look like a web address. Try something like example.com." };
  }
  url.search = "";
  // "example.com." is example.com: one website, with one day's limit.
  url.hostname = url.hostname.replace(/\.$/, "");
  return checkUrl(url);
}

/**
 * Query parameters that only record where a click came from (campaign tags and ad click IDs). Pages
 * reached with them are the same page, and their canonical rightly leaves them out. Anything not on
 * this list is treated as meaningful: a parameter that may choose a different page (?page=2, ?id=7).
 */
const TRACKING = /^(utm_[a-z_]+|gclid|gclsrc|gbraid|wbraid|dclid|fbclid|msclkid|ttclid|twclid|li_fat_id|igshid|yclid|mc_cid|mc_eid|_ga|_gl|_hsenc|_hsmi|mkt_tok|srsltid)$/i;

/** The tracking parameters on a URL, in order. */
export const trackingParams = (url: URL): string[] => [...url.searchParams.keys()].filter((k) => TRACKING.test(k));

/** The URL without tracking parameters (and without a "?" left behind when none remain); other parameters keep their order. */
export function withoutTracking(url: URL): URL {
  const clean = new URL(url);
  for (const key of trackingParams(url)) clean.searchParams.delete(key);
  if ([...clean.searchParams.keys()].length === 0) clean.search = "";
  return clean;
}

/** The same rules for a URL we are about to fetch (each redirect hop, robots.txt, the sitemap). */
export function checkUrl(url: URL): TargetResult {
  if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, reason: "Only http and https addresses can be audited." };
  if (url.username || url.password) return { ok: false, reason: "Addresses with a username or password can’t be audited." };
  if (url.port && url.port !== "80" && url.port !== "443") return { ok: false, reason: "Only sites on the standard web ports can be audited." };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (isIP(host.replace(/^\[|\]$/g, ""))) {
    return isPublicAddress(host) ? { ok: true, url } : { ok: false, reason: "That address is on a private network, so it can’t be audited." };
  }
  if (!host.includes(".") || host === "localhost" || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return { ok: false, reason: "Enter a public website address, like example.com." };
  }
  if (!/^[a-z0-9.-]+$/.test(host) || host.split(".").some((label) => !label || label.length > 63)) {
    return { ok: false, reason: "That doesn’t look like a valid domain." };
  }
  url.hash = "";
  return { ok: true, url };
}
