/*
 * Flags this site keeps in a Supabase user's app_metadata (writable only with the service role).
 * Pure, so the unit tests and scripts/db/admins.mjs and public.admin_grant() share the same rule.
 */

/**
 * Set when the post-checkout sign-in (src/app/auth/checkout-login/route.ts) signs an account in:
 * that proves a payment, not ownership of the inbox, although Supabase now reports the address as
 * confirmed. Cleared by the first sign-in that does prove the inbox (email link or Google, both
 * through src/app/auth/callback/route.ts). An account carrying it is never an administrator.
 */
export const UNPROVEN_INBOX_FLAG = "cb_inbox_unproven";

export function hasProvenInbox(user: { email_confirmed_at?: string | null; app_metadata?: Record<string, unknown> | null }): boolean {
  return Boolean(user.email_confirmed_at) && user.app_metadata?.[UNPROVEN_INBOX_FLAG] !== true;
}
