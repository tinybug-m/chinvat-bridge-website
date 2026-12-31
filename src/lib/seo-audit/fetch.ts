import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import type { Readable } from "node:stream";
import type { TLSSocket } from "node:tls";
import { SITE_URL } from "@/lib/constants";
import { checkUrl, isPublicAddress } from "./url";
import { BOT_TOKEN, type Politeness, type Purpose } from "./politeness";
import type { RedirectHop } from "./types";
import { botKey, signRequest } from "./web-bot-auth";

/*
 * The audit's only way out to the internet. Every connection resolves its hostname through
 * `guardedLookup`, which refuses the connection unless every address is public, so the check and the
 * connection use the same DNS answer. Redirects are followed by hand, each hop checked again. Bodies
 * are capped after decompression (a small gzip cannot expand into gigabytes), and every request has
 * a hard deadline.
 */

/*
 * An honest crawler name, without the "Mozilla/5.0 (compatible; …)" prefix. Common hosting bot protection
 * (SiteGround's among it) hangs up on or refuses clients that look like a browser but don't behave like
 * one, while letting self-identified crawlers through: with the prefix, 7 of 37 small-business sites
 * tested on 14 Dec 2026 could not be audited; without it, all but one could, and no site that worked
 * before stopped working.
 */
export const USER_AGENT = `${BOT_TOKEN}/1.0 (+${SITE_URL}/tools/seo-audit/bot)`;

/** The running audit's manners (politeness.ts): every request made inside `manners.run(…)` asks first. */
export const manners = new AsyncLocalStorage<Politeness>();

export class FetchFailure extends Error {
  readonly code: "blocked" | "dns" | "timeout" | "network" | "refused" | "too_many_redirects" | "tls" | "disallowed" | "unread" | "busy" | "query";
  readonly url?: string;
  constructor(
    /**
     * refused: the server dropped the connection without answering, usually bot protection.
     * disallowed, unread, busy: we didn't ask, because of the site's robots.txt or a 429 (politeness.ts).
     * query: we didn't ask, because the address has a "?" (fetchOnce).
     */
    code: FetchFailure["code"],
    message: string,
    /** disallowed: the address robots.txt keeps us from. */
    url?: string,
  ) {
    super(message);
    this.code = code;
    this.url = url;
  }
}

/** What went wrong with a request, in words for the visitor. */
function failureFor(error: NodeJS.ErrnoException, hostname: string): FetchFailure {
  if (error.code === "EBLOCKED") return new FetchFailure("blocked", "That site resolves to a private network address, so it can’t be audited.");
  if (error.code === "ENOTFOUND" || error.code === "ENODATA") return new FetchFailure("dns", `The domain ${hostname} could not be found.`);
  // Any other lookup failure (EAI_AGAIN, EBUSY) may be temporary, so it is not proof the domain is missing: it stays "network".
  if (error.syscall === "getaddrinfo") return new FetchFailure("network", `We couldn’t find the domain ${hostname}. Check the spelling. If it’s right, try again in a minute.`);
  // A reset during the TLS handshake ("socket disconnected before secure TLS connection") is a hang-up, not a certificate fault.
  if (error.code === "ECONNRESET" || error.code === "EPIPE") {
    return new FetchFailure(
      "refused",
      "The server hung up on our request without answering. The site is probably up: some hosts' bot protection drops unknown automated visitors like this audit while letting Google's crawler through. Google Search Console's URL Inspection shows what Googlebot gets.",
    );
  }
  if (/CERT|SSL|TLS/i.test(error.code ?? "") || /certificate|ssl|tls/i.test(error.message)) return new FetchFailure("tls", `The site’s HTTPS certificate was rejected: ${error.message}.`);
  return new FetchFailure("network", `The site could not be reached (${error.code ?? error.message}).`);
}

const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error, "", 0);
    if (addresses.length === 0 || !addresses.every((a) => isPublicAddress(a.address))) {
      const blocked = Object.assign(new Error(`Refusing to connect to a non-public address for ${hostname}`), { code: "EBLOCKED" });
      return callback(blocked, "", 0);
    }
    if (options.all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, addresses);
    const preferred = (options.family ? addresses.find((a) => a.family === options.family) : undefined) ?? addresses[0];
    callback(null, preferred.address, preferred.family);
  });
};

export interface FetchOptions {
  maxBytes: number;
  timeoutMs: number;
  accept?: string;
  method?: "GET" | "HEAD";
  /** Why we ask; decides what robots.txt and a busy server mean for it. Default "sample". */
  purpose?: Purpose;
}

export interface FetchResponse {
  url: string;
  status: number;
  headers: Record<string, string>;
  /** Each X-Robots-Tag line as sent: joined, nothing says where one crawler's directives end (directives.ts). */
  robotsHeaders: string[];
  body: Buffer;
  /** Body hit maxBytes and was cut short. */
  truncated: boolean;
  /** Bytes on the wire (before decompression). */
  transferBytes: number;
  /**
   * Time from the connection being ready (DNS, TCP and TLS done) to the response headers: the server's
   * own wait plus one round trip. Connection setup is left out because it measures the distance between
   * our server and the site, which visitors near the site don't pay.
   */
  ttfbMs: number;
  /** For https: when the server's certificate expires (ISO), as presented on this connection. */
  certificateExpires?: string;
  totalMs: number;
}

function decoder(encoding: string | undefined, source: Readable): Readable {
  switch ((encoding ?? "").trim().toLowerCase()) {
    case "gzip":
    case "x-gzip":
      return source.pipe(createGunzip());
    case "deflate":
      return source.pipe(createInflate());
    case "br":
      return source.pipe(createBrotliDecompress());
    default:
      return source;
  }
}

/**
 * One request, no redirects followed, if the site's robots.txt lets our checker make it. Never to an
 * address with a query string, wherever it came from (the visitor, a link, a sitemap or a redirect):
 * those can search, change or test somebody else's site, and every request the tool makes passes here.
 */
export async function fetchOnce(url: URL, options: FetchOptions): Promise<FetchResponse> {
  if (url.search) throw new FetchFailure("query", "The page sends visitors on to an address with a “?” in it, which our checker never opens.", url.href);
  const polite = manners.getStore();
  // Private addresses are refused in request(), before robots.txt there could be asked for.
  if (polite && checkUrl(new URL(url)).ok) {
    const refusal = await polite.refusal(url, options.purpose ?? "sample");
    if (refusal) throw new FetchFailure(refusal, refusal === "disallowed" ? "The site’s robots.txt asks our checker not to read this address." : "The site can’t take more requests now.", url.href);
  }
  const response = await send(url, options);
  polite?.answered(url, response.status);
  return response;
}

function send(url: URL, options: FetchOptions): Promise<FetchResponse> {
  const checked = checkUrl(new URL(url));
  if (!checked.ok) return Promise.reject(new FetchFailure("blocked", checked.reason));
  const started = performance.now();
  let connected: number | null = null;
  const key = botKey();
  const transport = url.protocol === "https:" ? https : http;

  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error: FetchFailure) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      request.destroy();
      reject(error);
    };
    const request = transport.request(
      url,
      {
        method: options.method ?? "GET",
        lookup: guardedLookup,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: options.accept ?? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "Accept-Encoding": "gzip, deflate, br",
          "Accept-Language": "en-GB,en;q=0.8",
          ...(key ? signRequest(url, new URL(SITE_URL).origin, key) : {}),
        },
        agent: false,
      },
      (response) => {
        const ttfbMs = performance.now() - (connected ?? started);
        let certificateExpires: string | undefined;
        const socket = response.socket as TLSSocket;
        if (typeof socket?.getPeerCertificate === "function") {
          const validTo = socket.getPeerCertificate()?.valid_to;
          const expires = validTo ? new Date(validTo) : null;
          if (expires && !Number.isNaN(expires.getTime())) certificateExpires = expires.toISOString();
        }
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(response.headers)) {
          if (value !== undefined) headers[name] = Array.isArray(value) ? value.join(name === "set-cookie" ? "\n" : ", ") : value;
        }
        let transferBytes = 0;
        response.on("data", (chunk: Buffer) => (transferBytes += chunk.length));
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(deadline);
          request.destroy();
          resolve({
            url: url.href,
            status: response.statusCode ?? 0,
            headers,
            robotsHeaders: response.headersDistinct["x-robots-tag"] ?? [],
            body: Buffer.concat(chunks),
            truncated,
            transferBytes,
            ttfbMs: Math.round(ttfbMs),
            totalMs: Math.round(performance.now() - started),
            ...(certificateExpires ? { certificateExpires } : {}),
          });
        };
        if (options.method === "HEAD") return finish();
        const body = decoder(headers["content-encoding"], response);
        body.on("data", (chunk: Buffer) => {
          if (settled) return;
          const room = options.maxBytes - size;
          if (chunk.length >= room) {
            chunks.push(chunk.subarray(0, room));
            size += room;
            truncated = true;
            finish();
            return;
          }
          chunks.push(chunk);
          size += chunk.length;
        });
        body.on("end", finish);
        // A broken compressed stream still leaves whatever decoded cleanly.
        body.on("error", finish);
        response.on("error", finish);
      },
    );
    const deadline = setTimeout(() => fail(new FetchFailure("timeout", `No complete response within ${Math.round(options.timeoutMs / 1000)} seconds.`)), options.timeoutMs);
    request.on("error", (error: NodeJS.ErrnoException) => fail(failureFor(error, url.hostname)));
    request.on("socket", (socket) => {
      socket.once(url.protocol === "https:" ? "secureConnect" : "connect", () => (connected = performance.now()));
    });
    request.end();
  });
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/** Follows up to `maxHops` redirects, returning the final response and every hop before it. */
export async function fetchFollowing(start: URL, options: FetchOptions & { maxHops?: number }): Promise<{ response: FetchResponse; hops: RedirectHop[] }> {
  const hops: RedirectHop[] = [];
  let url = start;
  const seen = new Set<string>();
  for (let i = 0; i <= (options.maxHops ?? 6); i++) {
    const response = await fetchOnce(url, options);
    const location = response.headers.location;
    if (!REDIRECTS.has(response.status) || !location) return { response, hops };
    hops.push({ url: url.href, status: response.status });
    let next: URL;
    try {
      next = new URL(location, url);
    } catch {
      return { response, hops };
    }
    if (seen.has(next.href)) throw new FetchFailure("too_many_redirects", "The page redirects in a loop.");
    seen.add(url.href);
    url = next;
  }
  throw new FetchFailure("too_many_redirects", "The page redirects too many times.");
}

/** The body as text, in the charset the response declares (UTF-8 otherwise). */
export function decodeBody(response: FetchResponse): string {
  const declared = /charset=["']?([\w-]+)/i.exec(response.headers["content-type"] ?? "")?.[1];
  const sniffed = declared ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(response.body.subarray(0, 2048).toString("latin1"))?.[1];
  try {
    return new TextDecoder(sniffed ?? "utf-8").decode(response.body);
  } catch {
    return new TextDecoder("utf-8").decode(response.body);
  }
}
