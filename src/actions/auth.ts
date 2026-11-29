"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSiteOrigin } from "@/lib/site-origin";
import { clientAddress } from "@/lib/client-address";
import { isRateLimited } from "@/lib/rate-limit";
import { signInLinkLimited } from "@/lib/sign-in-limits";

export interface SendMagicLinkResult {
  status: "sent" | "error";
  message: string;
}

export async function sendMagicLink(_prevState: SendMagicLinkResult | null, formData: FormData): Promise<SendMagicLinkResult> {
  const email = formData.get("email");

  if (typeof email !== "string" || !email.includes("@") || email.length > 254) {
    return { status: "error", message: "Enter a valid email address." };
  }

  const headerList = await headers();
  const address = clientAddress((name) => headerList.get(name), process.env);
  const limited = await signInLinkLimited(isRateLimited, address, email);
  if (limited) {
    return { status: "error", message: "You've requested a few links in a row — please wait a few minutes before trying again." };
  }

  const origin = await getSiteOrigin();
  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/callback?next=/dashboard` },
  });

  if (error) {
    // Code and status only: the error object can echo the address.
    console.error(`signInWithOtp failed (code=${error.code ?? "unknown"}, status=${error.status ?? "unknown"})`);

    if (error.code === "over_email_send_rate_limit") {
      return {
        status: "error",
        message: "You've requested a few links in a row — please wait a minute before trying again.",
      };
    }

    if (error.code === "email_address_invalid") {
      return { status: "error", message: "That doesn't look like a valid email address." };
    }

    return { status: "error", message: "Something went wrong sending the link. Please try again." };
  }

  return { status: "sent", message: `Check ${email} for a sign-in link.` };
}

export async function signInWithGoogle(): Promise<void> {
  const origin = await getSiteOrigin();
  const supabase = await createClient();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback?next=/dashboard` },
  });

  if (error || !data.url) {
    console.error(`signInWithOAuth failed (code=${error?.code ?? "no_url"})`);
    redirect("/login?error=google_auth_failed");
  }

  redirect(data.url);
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
