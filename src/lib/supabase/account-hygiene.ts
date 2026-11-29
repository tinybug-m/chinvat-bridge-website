import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Overwrites the password of an account nobody has confirmed yet with a random one nobody knows
 * (security audit M-1). The site never uses passwords, but Supabase's public sign-up accepts one,
 * so an unconfirmed account may carry a password chosen by whoever registered the address first;
 * when the real owner later confirms it by email link, that password would sign in as them.
 * Supabase does not let a repeat sign-up replace an existing password, so this holds.
 *
 * Only for unconfirmed accounts: changing a password revokes every session of the account, which
 * an unconfirmed account cannot have. The Custom Access Token hook (migration 20261124110000) is the
 * primary control; this covers a project where the hook is not enabled.
 */
export async function scrubUnconfirmedPassword(
  admin: SupabaseClient<Database>,
  user: { id: string; email_confirmed_at?: string | null }
): Promise<void> {
  if (user.email_confirmed_at) return;
  const { error } = await admin.auth.admin.updateUserById(user.id, { password: randomBytes(48).toString("base64url") });
  if (error) throw new Error(`password scrub failed (${error.code ?? error.status ?? "unknown"})`);
}
