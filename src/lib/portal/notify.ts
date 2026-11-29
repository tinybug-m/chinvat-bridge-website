import "server-only";
import { after } from "next/server";
import { headerSafe, sendMail, teamInbox } from "@/lib/mail";

/*
 * Portal email notifications. Each is scheduled with after(), so the action answers at once and a
 * slow or failing mail server never blocks or fails the write that triggered it. Client emails
 * carry a link, never the content: the portal (behind sign-in) is where the content is read.
 * `origin` comes from getSiteOrigin() in the action, before the response ends.
 */

interface CustomerRef {
  email: string;
  full_name: string | null;
  company_name: string | null;
}

const displayName = (customer: CustomerRef) => customer.company_name || customer.full_name || customer.email;
const greeting = (customer: CustomerRef) => `Hello${customer.full_name ? ` ${customer.full_name.split(/\s+/)[0]}` : ""},`;

export function notifyTeamOfClientMessage(customer: CustomerRef & { id: string }, body: string, origin: string) {
  after(() =>
    sendMail(
      {
        to: teamInbox(),
        subject: `Portal message from ${headerSafe(displayName(customer), 120)}`,
        replyTo: { name: headerSafe(customer.full_name || displayName(customer), 120), address: customer.email },
        fromName: "Chinvat Bridge portal",
        text: [
          `${displayName(customer)} (${customer.email}) sent a message in the client portal:`,
          "",
          body,
          "",
          "—",
          `Reply in the portal: ${origin}/admin/customers/${customer.id}#messages`,
        ].join("\n"),
      },
      "portal-notify",
    ),
  );
}

export function notifyClientOfReply(customer: CustomerRef, origin: string) {
  after(() =>
    sendMail(
      {
        to: customer.email,
        subject: "New message from Chinvat Bridge",
        replyTo: { name: "Chinvat Bridge", address: teamInbox() },
        text: [
          greeting(customer),
          "",
          "Your consultant has replied to you in the client portal.",
          "",
          `Read it here: ${origin}/dashboard/messages`,
          "",
          "Chinvat Bridge",
        ].join("\n"),
      },
      "portal-notify",
    ),
  );
}

export function notifyClientOfUpdate(customer: CustomerRef, title: string, kindLabel: string, origin: string) {
  after(() =>
    sendMail(
      {
        to: customer.email,
        subject: `New ${kindLabel.toLowerCase()}: ${headerSafe(title, 120)}`,
        replyTo: { name: "Chinvat Bridge", address: teamInbox() },
        text: [
          greeting(customer),
          "",
          `A new ${kindLabel.toLowerCase()} has been posted to your client portal: “${title}”.`,
          "",
          `Read it here: ${origin}/dashboard/updates`,
          "",
          "Chinvat Bridge",
        ].join("\n"),
      },
      "portal-notify",
    ),
  );
}
