import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { UNPROVEN_INBOX_FLAG } from "@/lib/auth-flags";

/** Same-site paths only: no absolute URL, no protocol-relative "//" and no "/\" (browsers read it as "//"). */
function safeNext(value: string | null): string {
  return value && /^\/(?![/\\])[^\\\s]*$/.test(value) ? value : "/dashboard";
}

/**
 * The owner has just proven the inbox. First every other session of the account ends and every
 * authenticator is removed: whoever opened those sessions (a post-checkout sign-in, possibly by someone
 * who paid with this address) never proved it.
 * Only then is the mark cleared, so a failure leaves the account marked (out of admin) rather than
 * proven with a stranger's session still open. Audit 27 Nov 2026: session survives the flag.
 */
async function proveInbox(supabase: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<void> {
  const { error: revokeError } = await supabase.auth.signOut({ scope: "others" });
  if (revokeError) {
    console.error(`[auth] could not end the account's other sessions (code=${revokeError.code ?? "unknown"}); inbox stays unproven`);
    return;
  }
  // Nor may an authenticator set up from one of those sessions survive: it would let its owner pass
  // the admin MFA step if this account ever became an administrator (security review, 28 Nov 2026).
  const admin = createAdminClient();
  const { data: factors, error: listError } = await admin.auth.admin.mfa.listFactors({ userId });
  for (const factor of factors?.factors ?? []) {
    const { error } = await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId });
    if (error) {
      console.error(`[auth] could not remove an authenticator (code=${error.code ?? "unknown"}); inbox stays unproven`);
      return;
    }
  }
  if (listError) {
    console.error(`[auth] could not list authenticators (code=${listError.code ?? "unknown"}); inbox stays unproven`);
    return;
  }
  const { error: flagError } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { [UNPROVEN_INBOX_FLAG]: null },
  });
  // Failing safe: the account simply stays out of admin until a later sign-in clears it.
  if (flagError) console.error(`[auth] could not clear the unproven-inbox flag (code=${flagError.code ?? "unknown"})`);
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      // Every sign-in that lands here (email link, Google) proves the inbox, so an account first
      // signed in by a post-checkout sign-in loses its "unproven" mark (src/lib/auth-flags.ts).
      if (data.user?.app_metadata?.[UNPROVEN_INBOX_FLAG]) await proveInbox(supabase, data.user.id);
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_failed`);
}
