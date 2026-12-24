import { CONTACT_EMAIL } from "@/lib/constants";

export const NEEDS = ["AI & Automation", "Workflows", "Software & Web", "SEO & Growth", "Not sure yet"] as const;
export type Need = (typeof NEEDS)[number];

/*
 * What a topic is called wherever a person reads it: the service names the footer and the /services/
 * pages use. The values above are the stored keys (enquiries, the chat's follow-ups in settings:site),
 * so they stay as they are and only the label changes.
 */
const NEED_LABELS: Record<Need, string> = {
  "AI & Automation": "AI Integration",
  Workflows: "Workflow Automation",
  "Software & Web": "Custom Software",
  "SEO & Growth": "SEO & Growth",
  "Not sure yet": "Not sure yet",
};

/** A topic's label; a value from before the labels (or any other text) is shown as it is. */
export const needLabel = (need: string) => NEED_LABELS[need as Need] ?? need;

export interface BriefValues {
  name: string;
  email: string;
  company: string;
  needs: string[];
  message: string;
}

export const EMPTY_BRIEF: BriefValues = { name: "", email: "", company: "", needs: [], message: "" };

// One plain address: the characters RFC 5321 allows unquoted in the local part, and dot-separated
// hostname labels. No commas, quotes, angle brackets or spaces, so the value used as the enquiry's
// Reply-To is always exactly one address (never a list or a "Name <addr>" form).
const EMAIL_PATTERN =
  /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;

export const isEmail = (value: string) => {
  const trimmed = value.trim();
  return trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
};

export interface BriefMessage {
  subject: string;
  body: string;
  mailto: string;
}

export function buildMessage(values: BriefValues): BriefMessage {
  const needs = NEEDS.filter((need) => values.needs.includes(need)).map(needLabel);
  const subject = `Project enquiry: ${needs.length ? needs.join(", ") : "General"}`;
  const body = [
    `Name: ${values.name.trim()}`,
    `Email: ${values.email.trim()}`,
    `Company: ${values.company.trim() || "—"}`,
    `Interested in: ${needs.join(", ") || "—"}`,
    "",
    values.message.trim(),
  ].join("\n");
  return {
    subject,
    body,
    mailto: `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  };
}

/**
 * A field people never see: anything in it suggests a bot. Browsers and password managers fill fields
 * by their name, so it has a name that means nothing to them, and the usual requests to leave it alone.
 */
export const TRAP = {
  name: "leave-empty",
  tabIndex: -1,
  autoComplete: "off",
  "aria-hidden": true,
  "data-1p-ignore": "",
  "data-bwignore": "",
  "data-lpignore": "true",
  "data-form-type": "other",
} as const;
