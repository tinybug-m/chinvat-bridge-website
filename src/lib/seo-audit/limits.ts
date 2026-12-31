/*
 * How often one website may be visited, whoever asks. Counted per website and not per visitor, because
 * a visitor can change their connection, and nobody should be able to aim this tool at a site they
 * don't own. The audit page, the checker's page (/tools/seo-audit/bot) and the methodology state these numbers from here.
 * Pure, so tests and pages use it directly.
 */

/** Different pages of one website audited in 24 hours. */
export const PAGES_PER_DAY = 3;
/** "Check again" runs for one website in 24 hours, on top of each page's first audit. */
export const RECHECKS_PER_DAY = 3;
/** How long a finished report is shown again instead of visiting the website. */
export const SAVED_HOURS = 24;

export const DAY_SECONDS = 24 * 60 * 60;

/** The website an address belongs to: www and the bare domain are one. */
export const siteOf = (hostname: string): string => hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");

/** One name for a page however it is typed: http or https, www or not, with or without a closing slash. */
export const pageKey = (url: URL): string => `${siteOf(url.hostname)}${url.pathname.replace(/\/+$/, "") || "/"}`;

/** Whether auditing `page` would go past the day's pages, given the pages of that website already audited. */
export function overPageLimit(page: string, audited: string[]): boolean {
  const pages = new Set(audited);
  return !pages.has(page) && pages.size >= PAGES_PER_DAY;
}

/** "just now", "12 minutes ago", "3 hours ago". */
export function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "just now";
  const [n, unit] = minutes < 60 ? [minutes, "minute"] : [Math.floor(minutes / 60), "hour"];
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}
