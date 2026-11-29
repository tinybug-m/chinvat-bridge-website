/*
 * Pure helpers shared by the client portal (/dashboard) and the admin CRM (/admin). No server-only
 * imports, so the unit tests (tests/unit/portal.test.mjs) load this file directly.
 */

export const CUSTOMER_STATUSES = ["active", "past_due", "cancelled", "pending", "paused"] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

/** What a client reads. */
export const CLIENT_STATUS_LABELS: Record<string, string> = {
  active: "Active",
  past_due: "Payment issue",
  cancelled: "Cancelled",
  pending: "Awaiting payment",
  paused: "Paused",
};

/** What the team reads. */
export const ADMIN_STATUS_LABELS: Record<string, string> = {
  active: "Active",
  past_due: "Past due",
  cancelled: "Cancelled",
  pending: "Awaiting payment",
  paused: "Paused",
};

export const ENQUIRY_STATUSES = ["new", "contacted", "qualified", "won", "lost"] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export const ENQUIRY_STATUS_LABELS: Record<EnquiryStatus, string> = {
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  won: "Won",
  lost: "Lost",
};

export const UPDATE_KINDS = ["update", "report", "milestone"] as const;
export type UpdateKind = (typeof UPDATE_KINDS)[number];
export const UPDATE_KIND_LABELS: Record<UpdateKind, string> = {
  update: "Update",
  report: "Report",
  milestone: "Milestone",
};

export const SPRINT_STATUSES = ["Scheduled", "In Progress", "In Review", "Complete"] as const;

const LONDON = "Europe/London";

/** "25 November 2026". Accepts an ISO timestamp; anything unparseable comes back as-is. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: LONDON });
}

/** "25 Nov 2026, 14:05" in UK time. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: LONDON,
  });
}

/** "3 days ago", "just now"; falls back to the date beyond a month. `now` is injectable for tests. */
export function formatRelative(value: string | null | undefined, now: number = Date.now()): string {
  if (!value) return "—";
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return value;
  const seconds = Math.round((now - then) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days < 31) return `${days} day${days === 1 ? "" : "s"} ago`;
  return formatDate(value);
}

/** Pounds in a plan's price label ("£1,299" → 1299). null when the label carries no amount. */
export function priceFromLabel(label: string | null | undefined): number | null {
  const match = /£\s*([\d,]+(?:\.\d{1,2})?)/.exec(label ?? "");
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) ? value : null;
}

export function formatPounds(value: number): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: value % 1 === 0 ? 0 : 2 }).format(value);
}

/** Minor units from Stripe (pence) as money in the given currency. */
export function formatMinorUnits(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: currency.toUpperCase() }).format(amount / 100);
}

/** Clamps progress to its steps and derives the labels the portal shows, so they never disagree. */
export function progressLabels(totalSteps: number, completedSteps: number) {
  const total = Math.max(1, Math.floor(Number.isFinite(totalSteps) ? totalSteps : 1));
  const completed = Math.min(total, Math.max(0, Math.floor(Number.isFinite(completedSteps) ? completedSteps : 0)));
  const percent = Math.round((completed / total) * 100);
  return {
    total,
    completed,
    percent,
    statusLabel: `${completed} / ${total} completed`,
    percentLabel: percent === 100 ? "Complete" : `${percent}% complete`,
  };
}

/**
 * The renewal line for a subscription, from Stripe's own reading when there is one. Manual text
 * (customers.next_billing_date) is the fallback for accounts the webhook has not synced.
 */
export function renewalLine(input: {
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean | null;
  manual: string | null;
}): string {
  if (input.status === "cancelled") return "Subscription ended";
  if (input.currentPeriodEnd) {
    const date = formatDate(input.currentPeriodEnd);
    return input.cancelAtPeriodEnd ? `Ends ${date}` : `Renews ${date}`;
  }
  return input.manual ?? "—";
}

/** An https URL, normalised; null for anything else (javascript:, data:, http:, malformed). */
export function safeHttpsUrl(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname.includes(".") ? url.toString() : null;
  } catch {
    return null;
  }
}

/** A website as typed by a client ("example.com") made into a link target, or null. */
export function websiteHref(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  return safeHttpsUrl(/^https?:\/\//i.test(raw) ? raw.replace(/^http:/i, "https:") : `https://${raw}`);
}

/** First initial of each of the first two words, for avatars. */
export function initials(value: string | null | undefined): string {
  const words = (value ?? "").trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((word) => word[0]!.toUpperCase()).join("") || "?";
}
