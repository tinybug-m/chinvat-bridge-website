import "server-only";
import { cache } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { hasProvenInbox } from "@/lib/auth-flags";

export interface AdminContext {
  user: User;
  /** The admin's own session client: Row Level Security (public.is_admin()) decides what it may do. */
  supabase: SupabaseClient<Database>;
}

/**
 * Returns the signed-in user and their session client if — and only if — the database says they
 * are an administrator (public.admin_users, checked by public.is_admin() under their own session).
 * Administrators are managed in the database: /admin/team (public.admin_grant / admin_revoke) or,
 * for the first one, scripts/db/admins.mjs. Nothing in the environment lists or grants them.
 *
 * Every admin Server Action must call this itself (not just gate the page), since an action can be
 * invoked directly regardless of what page rendered the form that calls it. RLS enforces the same
 * rule again on every read and write the returned client makes.
 */
export const requireAdmin = cache(async (): Promise<AdminContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // A proven inbox only: an unconfirmed address, or one only "confirmed" by a post-checkout sign-in
  // (src/lib/auth-flags.ts), never gets admin.
  if (!user || !hasProvenInbox(user)) return null;

  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error) {
    console.error(`[admin] is_admin check failed (code=${error.code ?? "unknown"})`);
    return null;
  }
  return isAdmin === true ? { user, supabase } : null;
});

/**
 * True when the visitor is signed in with a proven inbox but their session is only at aal1, so an
 * administrator must pass (or first set up) TOTP MFA at /admin/mfa. Admin pages call this when
 * requireAdmin() returned null: true means redirect to /admin/mfa, false means redirect to /login.
 * public.is_admin() requires aal2, so an admin without MFA reads as "not admin" until then.
 */
export async function needsAdminMfa(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !hasProvenInbox(user) || !(await isListedAdmin(user.id))) return false;
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) return false;
  return data.currentLevel === "aal1";
}

/**
 * Whether the account is in public.admin_users, whatever its session's assurance level. is_admin()
 * answers false below aal2, so the MFA step itself asks the table directly (service role, read only).
 * Never grants anything: requireAdmin() and RLS still decide every admin read and write.
 */
export async function isListedAdmin(userId: string): Promise<boolean> {
  const { data, error } = await createAdminClient().from("admin_users").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) {
    console.error(`[admin] admin_users lookup failed (code=${error.code ?? "unknown"})`);
    return false;
  }
  return data !== null;
}

/**
 * Whether the visitor is signed in as a listed administrator (any assurance level): used to keep the
 * team's own test runs out of visitor records. Never throws and never grants anything.
 */
export async function isTeamVisitor(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return !!user && hasProvenInbox(user) && (await isListedAdmin(user.id));
  } catch {
    return false;
  }
}

/**
 * Where an admin page sends someone requireAdmin() refused: an administrator still at aal1 to the MFA
 * step, any other signed-in account to their own portal (not back to sign-in, which would loop),
 * and a visitor with no session to /login.
 */
export async function adminFallbackPath(): Promise<string> {
  if (await needsAdminMfa()) return "/admin/mfa";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? "/dashboard" : "/login";
}
