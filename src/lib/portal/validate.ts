import { z } from "zod";
import { CUSTOMER_STATUSES, ENQUIRY_STATUSES, SPRINT_STATUSES, UPDATE_KINDS, safeHttpsUrl } from "./format";

/*
 * Form validation for the portal and admin Server Actions. Pure (zod only) so the unit tests load
 * it directly. Every schema trims, caps lengths to the database's checks, and turns empty optional
 * fields into null.
 */

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const required = (max: number, label: string) => text(max).min(1, `${label} is required.`);
const optional = (max: number) =>
  text(max)
    .optional()
    .transform((value) => (value ? value : null));
const uuid = z.string().uuid("Unknown record.");
const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

export const messageSchema = z.object({ body: required(5000, "A message") });

/*
 * Phone and website rules, the same as public.update_own_customer_profile's checks (migration
 * 20261128120000), so a value the form accepts is never refused by the database. A website may be "example.com" or an http(s) URL; no other scheme, no spaces, no markup.
 */
export const PHONE_PATTERN = /^[+()0-9 .-]{5,40}$/;
export function isWebsiteShape(value: string): boolean {
  if (value.length > 255 || /[\s\p{Cc}<>"'`\\]/u.test(value)) return false;
  return !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(value) || /^https?:\/\//i.test(value);
}
const phone = () => optional(40).refine((value) => !value || PHONE_PATTERN.test(value), "Enter a valid phone number.");
const website = () => optional(255).refine((value) => !value || isWebsiteShape(value), "Enter a website like example.com or https://example.com.");

export const profileSchema = z.object({
  fullName: optional(120),
  companyName: optional(160),
  phone: phone(),
  website: website(),
});

export const customerDetailsSchema = z.object({
  customerId: uuid,
  status: z.enum(CUSTOMER_STATUSES),
  practiceLead: optional(120),
  nextBillingDate: optional(80),
  fullName: optional(120),
  companyName: optional(160),
  phone: phone(),
  website: website(),
  country: optional(80),
  targetMarket: optional(160),
});

export const progressSchema = z
  .object({
    id: uuid.optional().or(z.literal("").transform(() => undefined)),
    customerId: uuid,
    label: required(120, "A label"),
    totalSteps: int(1, 1000),
    completedSteps: int(0, 1000),
    note: optional(500),
    sortOrder: int(-1000, 1000).default(0),
  })
  .refine((value) => value.completedSteps <= value.totalSteps, {
    message: "Completed can't be more than the total.",
    path: ["completedSteps"],
  });

export const sprintSchema = z.object({
  id: uuid.optional().or(z.literal("").transform(() => undefined)),
  customerId: uuid,
  title: required(160, "A title"),
  detail: required(500, "Detail"),
  status: z.enum(SPRINT_STATUSES),
  itemDate: required(40, "A date"),
  sortOrder: int(-1000, 1000).default(0),
});

export const updateSchema = z.object({
  customerId: uuid,
  title: required(160, "A title"),
  body: required(5000, "A body"),
  kind: z.enum(UPDATE_KINDS).default("update"),
  linkUrl: optional(2000).refine((value) => !value || safeHttpsUrl(value) !== null, "Links must start with https://"),
  notify: z
    .string()
    .optional()
    .transform((value) => value === "on"),
});

export const noteSchema = z.object({ customerId: uuid, body: required(5000, "A note") });

export const teamMessageSchema = z.object({
  customerId: uuid,
  body: required(5000, "A message"),
  notify: z
    .string()
    .optional()
    .transform((value) => value === "on"),
});

export const enquirySchema = z.object({
  id: uuid,
  status: z.enum(ENQUIRY_STATUSES),
  notes: optional(5000),
});

export const recordRefSchema = z.object({ id: uuid, customerId: uuid });

/** FormData as a plain object of its string fields; files are ignored. */
export function formFields(formData: FormData): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

/** The first validation message, for a form's single status line. */
export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the form and try again.";
}
