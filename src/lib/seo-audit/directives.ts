/*
 * Robots directives as Google applies them to web search, from the robots and googlebot meta tags and
 * the X-Robots-Tag header (Google's robots meta tag specifications, read 17 Dec 2026):
 *  - a header line may open with a crawler's name, and then every directive after it on that line is for
 *    that crawler only ("otherbot: noindex, nofollow"), until another crawler is named;
 *  - directives with no crawler name are for every crawler;
 *  - when directives conflict, the more restrictive one applies, so they simply add up;
 *  - unavailable_after takes a page out of results after a date, and is ignored when the date isn't valid.
 * Header lines must be passed separately: joined with commas, nothing says where a named crawler's end.
 * Also reads what Lighthouse reports about the same directives once the page has rendered.
 * Pure, so tests run it directly.
 */

import type { RenderedIndexing } from "./types";

/** Directives that carry a value after a colon, so the colon doesn't mark a crawler's name. */
const VALUED = new Set(["max-snippet", "max-image-preview", "max-video-preview", "unavailable_after"]);
const WEEKDAY = /^(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?$/i;

export interface RobotsDirectives {
  /** Lower-case directives that apply to Google: "noindex", "max-snippet:20". "none" is spelled out as noindex and nofollow. */
  rules: Set<string>;
  /** The dates given with unavailable_after, as written. */
  unavailableAfter: string[];
}

export function googleDirectives(metaContents: string[], headerLines: string[] = []): RobotsDirectives {
  const found: RobotsDirectives = { rules: new Set(), unavailableAfter: [] };
  // The meta tag's own name says who it is for, so its content never names a crawler.
  for (const content of metaContents) collect(content, false, found);
  for (const line of headerLines) collect(line, true, found);
  if (found.rules.has("none")) {
    found.rules.add("noindex");
    found.rules.add("nofollow");
  }
  return found;
}

function collect(line: string, mayNameCrawler: boolean, into: RobotsDirectives) {
  const parts = line.split(",");
  let crawler: string | null = null;
  for (let i = 0; i < parts.length; i++) {
    let part = parts[i].trim();
    let split = /^([^:\s]+)\s*:\s*([\s\S]*)$/.exec(part);
    if (mayNameCrawler && split && !VALUED.has(split[1].toLowerCase())) {
      crawler = split[1].toLowerCase();
      part = split[2].trim();
      split = /^([^:\s]+)\s*:\s*([\s\S]*)$/.exec(part);
    }
    const name = (split?.[1] ?? part).toLowerCase();
    let value = split?.[2].trim() ?? "";
    // RFC 822 and RFC 850 dates have a comma after the weekday: "Fri, 25 Jun 2010 15:00:00 GMT".
    if (name === "unavailable_after" && WEEKDAY.test(value) && /^\s*\d/.test(parts[i + 1] ?? "")) value = `${value}, ${parts[++i].trim()}`;
    if (!name || (crawler !== null && crawler !== "*" && crawler !== "googlebot")) continue;
    if (name === "unavailable_after") into.unavailableAfter.push(value);
    else into.rules.add(split ? `${name}:${value.toLowerCase()}` : name);
  }
}

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const HOUR = 60 * 60 * 1000;
/** Hours from UTC for the zone names RFC 822 defines. */
const ZONES: Record<string, number> = { z: 0, ut: 0, utc: 0, gmt: 0, est: -5, edt: -4, cst: -6, cdt: -5, mst: -7, mdt: -6, pst: -8, pdt: -7 };

/**
 * When a date written for unavailable_after falls, as the earliest and latest moment it can mean: a date
 * with no time covers its whole day, and one with no known time zone could be in any. Null when it isn't
 * in one of the formats Google names (ISO 8601, RFC 822, RFC 850): 09/10/2026, say, reads two ways.
 */
export function dateRange(text: string): { earliest: number; latest: number } | null {
  const value = text.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]+(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(z|[a-z]{2,4}|[+-]\d{2}:?\d{2})?)?$/i.exec(value);
  const rfc = iso ? null : /^(?:[a-z]+,?\s+)?(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s-](\d{4}|\d{2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(z|[a-z]{2,4}|[+-]\d{2}:?\d{2})?)?$/i.exec(value);
  const m = iso ?? rfc;
  if (!m) return null;
  const month = iso ? Number(m[2]) - 1 : MONTHS.indexOf(m[2].toLowerCase());
  const day = Number(iso ? m[3] : m[1]);
  const written = iso ? m[1] : m[3];
  // Two-digit years (RFC 850): 00–69 are this century.
  const year = written.length === 4 ? Number(written) : Number(written) + (Number(written) < 70 ? 2000 : 1900);
  const [hours, minutes, seconds] = [m[4], m[5], m[6]].map((part) => Number(part ?? 0));
  const start = Date.UTC(year, month, day, hours, minutes, seconds);
  const read = new Date(start);
  // Date.UTC rolls 31 June over to 1 July: a date that doesn't exist isn't valid.
  if (month < 0 || read.getUTCMonth() !== month || read.getUTCDate() !== day || hours > 23 || minutes > 59 || seconds > 60) return null;
  const zone = m[7]?.toLowerCase();
  const numeric = /^([+-])(\d{2}):?(\d{2})$/.exec(zone ?? "");
  const offset = numeric ? (numeric[1] === "-" ? -1 : 1) * (Number(numeric[2]) + Number(numeric[3]) / 60) : zone ? ZONES[zone] : undefined;
  const end = m[4] === undefined ? start + 24 * HOUR : start;
  return offset === undefined ? { earliest: start - 14 * HOUR, latest: end + 12 * HOUR } : { earliest: start - offset * HOUR, latest: end - offset * HOUR };
}

/**
 * Whether an unavailable_after date has passed. "unclear" when it depends on the time zone, "invalid"
 * when the date can't be read (Google ignores the directive then).
 */
export function expiry(date: string, now = Date.now()): "expired" | "future" | "unclear" | "invalid" {
  const range = dateRange(date);
  if (!range) return "invalid";
  return now > range.latest ? "expired" : now < range.earliest ? "future" : "unclear";
}

/** True when the directives keep the page out of Google's results now. */
export const keepsOut = (directives: RobotsDirectives, now = Date.now()) => directives.rules.has("noindex") || directives.unavailableAfter.some((date) => expiry(date, now) === "expired");

/** The parts of a PageSpeed Insights lighthouseResult read here. */
export interface LighthouseRun {
  mainDocumentUrl?: string;
  finalDisplayedUrl?: string;
  finalUrl?: string;
  runtimeError?: { code?: string };
  audits?: Record<string, { title?: string; score?: number | null; warnings?: string[]; details?: { items?: { source?: string | { type?: string; snippet?: string; url?: string } }[] } }>;
}

/**
 * What Lighthouse's is-crawlable audit found on the page after its scripts ran. Undefined when the audit
 * is missing or errored: no evidence either way. It fails only when every crawler it knows is blocked;
 * Googlebot blocked alone comes as a warning on a passing audit.
 */
export function renderedIndexing(lighthouse: LighthouseRun | undefined): RenderedIndexing | null | undefined {
  const audit = lighthouse?.audits?.["is-crawlable"];
  if (!lighthouse || lighthouse.runtimeError?.code || typeof audit?.score !== "number") return undefined;
  const meta: RenderedIndexing["meta"] = [];
  const other: string[] = [];
  if (audit.score === 0) {
    for (const { source } of audit.details?.items ?? []) {
      const tag = typeof source === "object" ? /^<meta name="([^"]*)" content="([\s\S]*)"\s*\/?>$/i.exec(source.snippet ?? "") : null;
      if (tag && /^(robots|googlebot)$/i.test(tag[1])) meta.push({ name: tag[1].toLowerCase(), content: tag[2] });
      else if (typeof source === "string") other.push(source);
      else if (source?.type === "source-location") other.push(`A rule in ${source.url ?? "robots.txt"}`);
    }
    if (meta.length === 0 && other.length === 0) other.push(audit.title ?? "Page is blocked from indexing");
  } else {
    other.push(...(audit.warnings ?? []).filter((w) => /\bgooglebot\b/i.test(w)));
  }
  if (meta.length === 0 && other.length === 0) return null;
  return { url: lighthouse.mainDocumentUrl ?? lighthouse.finalDisplayedUrl ?? lighthouse.finalUrl ?? null, meta, other };
}
