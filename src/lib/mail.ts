import "server-only";
import nodemailer from "nodemailer";
import { CONTACT_EMAIL } from "@/lib/constants";

/*
 * Outgoing email through Gmail (Google Workspace) SMTP: contact enquiries and portal notifications.
 *
 * - ENQUIRY_DELIVERY=log logs instead of sending (test runs, `pnpm start:e2e`), never honoured on
 *   Vercel's production deployment.
 * - Without GMAIL_USER / GMAIL_APP_PASSWORD a development server logs; production reports
 *   "unavailable" so callers can tell the visitor.
 * - Errors are logged by name and code only: the error object can echo addresses and bodies.
 */

export type MailResult = "sent" | "logged" | "unavailable" | "error";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: { name: string; address: string };
  /** Shown as the sender's name; the address is always GMAIL_USER. */
  fromName?: string;
}

/** The team inbox that receives enquiries and client messages. */
export function teamInbox(): string {
  return process.env.ENQUIRY_TO || CONTACT_EMAIL;
}

/** One line per field, no CR/LF: header-safe. */
export const headerSafe = (value: string, max = 200) => value.replace(/[\r\n]+/g, " ").trim().slice(0, max);

export async function sendMail(message: MailMessage, tag = "mail"): Promise<MailResult> {
  const subject = headerSafe(message.subject);

  if (process.env.ENQUIRY_DELIVERY === "log" && process.env.VERCEL_ENV !== "production") {
    console.info(`[${tag}] ENQUIRY_DELIVERY=log; not sending.\nSubject: ${subject}`);
    return "logged";
  }

  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[${tag}] GMAIL_USER / GMAIL_APP_PASSWORD not set; not sending.\nSubject: ${subject}\n\n${message.text}`);
      return "logged";
    }
    console.error(`[${tag}] GMAIL_USER / GMAIL_APP_PASSWORD missing in production`);
    return "unavailable";
  }

  try {
    const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
    await transport.sendMail({
      from: { name: message.fromName ?? "Chinvat Bridge", address: user },
      to: message.to,
      replyTo: message.replyTo,
      subject,
      text: message.text,
    });
    return "sent";
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String((error as { code?: unknown }).code) : "unknown";
    console.error(`[${tag}] sendMail failed (${error instanceof Error ? error.name : "error"}, code=${code})`);
    return "error";
  }
}
