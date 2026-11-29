"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasProvenInbox } from "@/lib/auth-flags";
import { isListedAdmin } from "@/lib/admin";

export interface MfaResult {
  message: string;
}

export interface EnrolResult {
  message?: string;
  enrolment?: { factorId: string; qrCode: string; secret: string };
}

const GENERIC_ERROR = "That code didn’t work. Check the code in your authenticator app and try again.";

/** A signed-in administrator with a proven inbox, or a redirect to /login. Every action calls this itself. */
async function requireMfaUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !hasProvenInbox(user) || !(await isListedAdmin(user.id))) redirect("/login");
  return { supabase, user };
}

/**
 * Verifies a six-digit code against one of the caller's own TOTP factors (enrolment confirmation or
 * a sign-in challenge: both are challengeAndVerify), which upgrades the session to aal2.
 */
export async function verifyAdminMfa(_prev: MfaResult | null, formData: FormData): Promise<MfaResult> {
  const { supabase } = await requireMfaUser();

  const factorId = formData.get("factorId");
  const code = String(formData.get("code") ?? "").replace(/\s+/g, "");
  if (typeof factorId !== "string" || !/^\d{6}$/.test(code)) {
    return { message: "Enter the six-digit code from your authenticator app." };
  }

  // Only a TOTP factor that belongs to this user may be used.
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError || !factors?.all.some((f) => f.id === factorId && f.factor_type === "totp")) {
    return { message: GENERIC_ERROR };
  }

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) {
    console.error(`[mfa] verify failed (code=${error.code ?? "unknown"})`);
    return { message: GENERIC_ERROR };
  }
  redirect("/admin");
}

/**
 * Starts TOTP enrolment: removes the caller's abandoned unverified factors, then enrols a new one.
 * Refused when a verified factor already exists (that session must use the challenge instead).
 * Runs once per click, from an action, so a re-render of the page never replaces the secret the
 * user is in the middle of scanning.
 */
export async function startAdminEnrolment(): Promise<EnrolResult> {
  const { supabase } = await requireMfaUser();

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = (factors?.all ?? []).filter((f) => f.factor_type === "totp");
  if (totp.some((f) => f.status === "verified")) redirect("/admin/mfa");
  for (const stale of totp) {
    await supabase.auth.mfa.unenroll({ factorId: stale.id });
  }

  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Chinvat Bridge" });
  if (error || !data) {
    console.error(`[mfa] enrol failed (code=${error?.code ?? "unknown"})`);
    return { message: "We couldn’t start two-factor setup just now. Please try again." };
  }
  return { enrolment: { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret } };
}
