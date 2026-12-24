/*
 * Turns the journey a contact message carries (components/site/journey.ts) into lines for the
 * enquiry email. Everything arrives from the browser, so only plain site paths and bare host
 * names survive; anything else is dropped rather than repaired.
 */

export interface JourneyInput {
  entry?: unknown;
  referrer?: unknown;
  previous?: unknown;
  audit?: unknown;
}

const oneLine = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "");

/** A path on this site; "//host" is another site (protocol-relative), so it is refused. */
const PATH = /^\/(?!\/)[\w\-./%~@]*$/;
/** URLSearchParams output: percent-encoded, with "+" for spaces; "*" is left unencoded. */
const QUERY = /^[\w\-.=&%+*]*$/;

/**
 * A site path, optionally with a query string of plain characters. An unusable query is dropped
 * on its own, so a campaign tag with odd characters never costs the landing page itself.
 */
export const sitePath = (value: unknown) => {
  const [path, query, ...rest] = oneLine(value, 300).split("?");
  if (!PATH.test(path ?? "")) return "";
  return query && !rest.length && QUERY.test(query) ? `${path}?${query}` : path;
};

/** A bare host name, such as www.google.com. */
export const hostName = (value: unknown) => {
  const host = oneLine(value, 253).toLowerCase();
  return /^[a-z0-9.-]+$/.test(host) ? host : "";
};

/** An audited page as host and path (example.com/services), nothing else. */
const AUDITED = /^[a-z0-9.-]+\.[a-z]{2,}(\/[\w\-./%~@]*)?$/i;

/** The SEO audit the visitor ran before writing, as one line; empty when there was none or it doesn't check out. */
export function auditLine(audit: unknown): string {
  if (!audit || typeof audit !== "object") return "";
  const { page, score, problems } = audit as Record<string, unknown>;
  const where = oneLine(page, 200);
  if (!AUDITED.test(where)) return "";
  const scored = typeof score === "number" && Number.isInteger(score) && score >= 0 && score <= 100 ? `score ${score}/100` : "no score (the page couldn't be read)";
  const count = typeof problems === "number" && Number.isInteger(problems) && problems >= 0 && problems < 1000 ? `, ${problems} to fix` : "";
  return `SEO audit run: ${where} (${scored}${count})`;
}

/** Which pages led to the enquiry, so the team can see what prompted it. Empty when unknown. */
export function journeyLines(journey: JourneyInput | undefined): string[] {
  const entry = sitePath(journey?.entry);
  const referrer = hostName(journey?.referrer);
  const previous = sitePath(journey?.previous);
  const audit = auditLine(journey?.audit);
  return [
    ...(entry ? [`First page: ${entry}${referrer ? ` (from ${referrer})` : " (direct or unknown)"}`] : []),
    ...(previous && previous !== entry ? [`Page before contact: ${previous}`] : []),
    ...(audit ? [audit] : []),
  ];
}

/** Nobody reads the greeting, picks a topic, writes and fills in details in under three seconds. */
const MIN_ELAPSED = 3000;
const SPAM_NOTE = "Possible spam, not emailed: ";

/**
 * Why a message looks like a bot's, or "". Such a message is still kept, with this as the first line of its
 * journey: a browser can fill the hidden field for a real customer, and a dropped message is never missed.
 */
export function spamNote(website: unknown, elapsed: unknown): string {
  if (website) return `${SPAM_NOTE}the form's hidden field was filled in.`;
  if (typeof elapsed !== "number" || elapsed < MIN_ELAPSED) return `${SPAM_NOTE}it was sent within three seconds.`;
  return "";
}

export const isPossibleSpam = (journey: string | null) => !!journey?.startsWith(SPAM_NOTE);
