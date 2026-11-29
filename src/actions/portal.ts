"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStripeClient } from "@/lib/stripe";
import { getSiteOrigin } from "@/lib/site-origin";
import { isRateLimited } from "@/lib/rate-limit";
import { fail, ok, type ActionResult } from "@/lib/portal/action-result";
import { firstIssue, formFields, messageSchema, profileSchema } from "@/lib/portal/validate";
import { websiteHref } from "@/lib/portal/format";
import { notifyTeamOfClientMessage } from "@/lib/portal/notify";

/*
 * The client portal's Server Actions. Each reads the session itself (an action can be called
 * directly, whatever page rendered its form) and writes under the client's own session, so Row
 * Level Security limits every write to their own rows (migration 20261125120000).
 */

const MESSAGE_WINDOWS = [
  { name: "10m", limit: 20, windowSeconds: 10 * 60 },
  { name: "1d", limit: 100, windowSeconds: 24 * 60 * 60 },
];

async function sessionCustomer() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: customer } = await supabase
    .from("customers")
    .select("id, email, full_name, company_name, stripe_customer_id")
    .eq("id", user.id)
    .maybeSingle();
  return customer ? { supabase, user, customer } : null;
}

export async function sendClientMessage(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await sessionCustomer();
  if (!session) return fail("Your session has ended. Sign in again to send messages.");
  const parsed = messageSchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));

  if (await isRateLimited("portal-message", session.user.id, MESSAGE_WINDOWS)) {
    return fail("You've sent a lot of messages in a short time. Please wait a few minutes.");
  }

  const { error } = await session.supabase.from("customer_messages").insert({
    customer_id: session.customer.id,
    author_kind: "client",
    author_id: session.user.id,
    body: parsed.data.body,
  });
  if (error) {
    console.error(`[portal] message insert failed (code=${error.code ?? "unknown"})`);
    return fail("Your message wasn't sent. Please try again.");
  }

  notifyTeamOfClientMessage(session.customer, parsed.data.body, await getSiteOrigin());
  revalidatePath("/dashboard", "layout");
  return ok("Message sent. Your consultant will reply here and by email.");
}

/** Marks the team's messages as read. Called when the client opens the conversation. */
export async function markClientMessagesRead(): Promise<void> {
  const session = await sessionCustomer();
  if (!session) return;
  const { data, error } = await session.supabase.rpc("mark_messages_read", { p_customer_id: session.customer.id });
  if (error) console.error(`[portal] mark messages read failed (code=${error.code ?? "unknown"})`);
  if (data) revalidatePath("/dashboard", "layout");
}

/** Marks the client's updates as read. Called when they open the updates page. */
export async function markClientUpdatesRead(): Promise<void> {
  const session = await sessionCustomer();
  if (!session) return;
  const { data, error } = await session.supabase.rpc("mark_updates_read");
  if (error) console.error(`[portal] mark updates read failed (code=${error.code ?? "unknown"})`);
  if (data) revalidatePath("/dashboard", "layout");
}

export async function updateClientProfile(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await sessionCustomer();
  if (!session) return fail("Your session has ended. Sign in again to update your details.");
  const parsed = profileSchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));

  const website = parsed.data.website;
  if (website && !websiteHref(website)) return fail("Enter your website as a domain, such as example.com.");

  const { data, error } = await session.supabase.rpc("update_own_customer_profile", {
    p_full_name: parsed.data.fullName ?? "",
    p_company_name: parsed.data.companyName ?? "",
    p_phone: parsed.data.phone ?? "",
    p_website: website ?? "",
  });
  if (error || data !== true) {
    console.error(`[portal] profile update failed (code=${error?.code ?? "no_row"})`);
    return fail("Your details weren't saved. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return ok("Your details have been saved.");
}

/**
 * Opens Stripe's billing portal (payment method, invoices, cancellation) for the signed-in client.
 * The customer id comes from their own row, never from the form.
 */
export async function openBillingPortal(): Promise<ActionResult> {
  const session = await sessionCustomer();
  if (!session) return fail("Your session has ended. Sign in again to manage billing.");
  const stripeCustomerId = session.customer.stripe_customer_id;
  if (!stripeCustomerId) return fail("There's no billing account linked yet. Send us a message and we'll sort it out.");

  let url: string;
  try {
    const portal = await getStripeClient().billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: `${await getSiteOrigin()}/dashboard/billing`,
    });
    url = portal.url;
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String((error as { code?: unknown }).code) : "unknown";
    console.error(`[portal] billing portal session failed (code=${code})`);
    return fail("Billing management isn't available right now. Please try again shortly or send us a message.");
  }
  redirect(url);
}

/** Signs the account out on every device (revokes all refresh tokens), then here. */
export async function signOutEverywhere(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) console.error(`[portal] global sign-out failed (code=${error.code ?? "unknown"})`);
  redirect("/login?notice=signed_out_everywhere");
}
