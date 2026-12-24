"use server";

import { headers } from "next/headers";
import { NEEDS, isEmail, needLabel } from "@/components/home/contact/brief";
import { SITE_URL } from "@/lib/constants";
import { sendMail, teamInbox } from "@/lib/mail";
import { createAdminClient } from "@/lib/supabase/admin";
import { journeyLines, spamNote, type JourneyInput } from "@/lib/enquiry-journey";
import { clientAddress } from "@/lib/client-address";
import { isRateLimited } from "@/lib/rate-limit";

/*
 * Stores a message from the website as a lead (public.enquiries, worked in /admin/enquiries) and sends
 * it to the team's inbox through Gmail SMTP (src/lib/mail.ts), so the visitor never leaves the page.
 * Reply-To is the visitor, so answering is one click in Gmail. The visitor is told it went through
 * when either the lead was stored or the email was sent; only when both fail do they see an error.
 * A message that looks like a bot's is stored with a note and not emailed; it is never dropped.
 */

export interface EnquiryInput {
  name: string;
  email: string;
  company: string;
  need: string;
  message: string;
  /** Honeypot: a field people never see. Anything in it means a bot. */
  website: string;
  /** Milliseconds between the conversation opening and sending. */
  elapsed: number;
  /** Which pages led here (components/site/journey.ts); optional, so older clients still send. */
  journey?: JourneyInput;
}

export type EnquiryResult = { status: "sent" } | { status: "invalid" | "limited" | "unavailable" | "error"; message: string };

const LIMITS = { name: 120, email: 254, company: 160, message: 5000 };
/** Per client address, shared across every server instance (src/lib/rate-limit.ts). */
const RATE_WINDOWS = [
  { name: "10m", limit: 5, windowSeconds: 10 * 60 },
  { name: "1d", limit: 20, windowSeconds: 24 * 60 * 60 },
];

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "");

export async function sendEnquiry(input: EnquiryInput): Promise<EnquiryResult> {
  const name = clean(input?.name, LIMITS.name);
  const email = clean(input?.email, LIMITS.email);
  const company = clean(input?.company, LIMITS.company);
  const need = (NEEDS as readonly string[]).includes(input?.need) ? input.need : "";
  const message = typeof input?.message === "string" ? input.message.trim().slice(0, LIMITS.message) : "";

  if (!name || !isEmail(email) || !message) {
    return { status: "invalid", message: "Something was missing. Check your name, email and message." };
  }
  const headerList = await headers();
  const address = clientAddress((name) => headerList.get(name), process.env);
  if (await isRateLimited("enquiry", address, RATE_WINDOWS)) {
    return { status: "limited", message: "That’s a few messages in a row. Please wait a few minutes and try again." };
  }

  const spam = spamNote(input.website, input.elapsed);
  const subject = `${spam ? "Possible spam: " : ""}New enquiry: ${needLabel(need) || "General"} – ${name}${company ? `, ${company}` : ""}`;
  const text = [
    `Name: ${name}`,
    `Email: ${email}`,
    `Company: ${company || "—"}`,
    `Interested in: ${needLabel(need) || "—"}`,
    "",
    message,
    "",
    "—",
    ...journeyLines(input.journey),
    `Saved to the enquiries list: ${SITE_URL}/admin/enquiries`,
    `Sent from the website, ${new URL(SITE_URL).hostname.replace(/^www\./, "")}. Reply to this email to answer them directly.`,
  ].join("\n");

  const stored = await storeEnquiry({ name, email, company, need, message, journey: [spam, ...journeyLines(input.journey)].filter(Boolean).join("\n") });
  // Kept for a person to judge, out of the inbox. The sender is told the same as anyone, so a bot learns nothing.
  if (spam && stored) return { status: "sent" };

  const delivery = await sendMail(
    { to: teamInbox(), subject, text, replyTo: { name, address: email }, fromName: "Chinvat Bridge website" },
    "enquiry",
  );
  const delivered = delivery === "sent" || delivery === "logged";
  if (stored && delivery === "sent") await markEnquiryDelivered(stored);

  // A stored lead reaches the team through /admin/enquiries even when the email does not.
  if (delivered || stored) return { status: "sent" };
  if (delivery === "unavailable") return { status: "unavailable", message: "Our messages aren’t going through right now." };
  return { status: "error", message: "That didn’t go through." };
}

/** Saves the lead (service role; public.enquiries is admin-only). Returns its id, or null on failure. */
async function storeEnquiry(row: { name: string; email: string; company: string; need: string; message: string; journey: string }): Promise<string | null> {
  try {
    const { data, error } = await createAdminClient()
      .from("enquiries")
      .insert({
        name: row.name,
        email: row.email,
        company: row.company || null,
        need: row.need || null,
        message: row.message,
        journey: row.journey.slice(0, 2000) || null,
      })
      .select("id")
      .single();
    if (error) {
      console.error(`[enquiry] store failed (code=${error.code ?? "unknown"})`);
      return null;
    }
    return data.id;
  } catch (error) {
    console.error(`[enquiry] store failed (${error instanceof Error ? error.name : "error"})`);
    return null;
  }
}

async function markEnquiryDelivered(id: string): Promise<void> {
  const { error } = await createAdminClient().from("enquiries").update({ email_delivered: true }).eq("id", id);
  if (error) console.error(`[enquiry] delivery flag failed (code=${error.code ?? "unknown"})`);
}
