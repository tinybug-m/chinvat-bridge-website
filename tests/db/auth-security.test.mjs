// Authentication security against a LOCAL Supabase stack (real GoTrue, real Postgres, the repo's
// migrations and supabase/config.toml): password sign-in refusal (audit M-1), MFA step-up, session
// revocation when an inbox is proven or an administrator is added, and the admin checks.
//   . <(supabase status -o env | sed 's/^API_URL=/NEXT_PUBLIC_SUPABASE_URL=/; s/^ANON_KEY=/NEXT_PUBLIC_SUPABASE_ANON_KEY=/; s/^SERVICE_ROLE_KEY=/SUPABASE_SERVICE_ROLE_KEY=/')
//   node --test tests/db/auth-security.test.mjs
// Skips itself unless the Supabase URL is loopback (tests/support/local-supabase.mjs).
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, describe, test } from "node:test";
import { SUPABASE_URL, anon, createCustomer, createUser, deleteUsers, localSkipReason, service, signIn, signInAdmin, testEmail, totp } from "../support/local-supabase.mjs";

const skip = localSkipReason();
const password = () => `Pw-${randomBytes(12).toString("base64url")}`;

describe("authentication security", { skip: skip ?? false }, () => {
  const created = [];
  after(async () => {
    await deleteUsers(created);
  });

  test("M-1: a password registered by someone else never signs in, even after the owner confirms the address", async () => {
    const email = testEmail("m1-victim");
    const attackerPassword = password();

    // The attacker registers the victim's address through the public sign-up with their own password.
    const attacker = anon();
    const { data: signUp, error: signUpError } = await attacker.auth.signUp({ email, password: attackerPassword });
    assert.equal(signUpError, null);
    const userId = signUp.user.id;
    created.push(userId);
    assert.equal(signUp.session, null, "confirmations are on, so sign-up itself gives no session");

    // The real owner signs in by email link, which confirms the account.
    const owner = await signIn(email);
    const { data: ownerUser } = await owner.auth.getUser();
    assert.ok(ownerUser.user.email_confirmed_at, "the owner's link confirmed the account");

    // Control: a wrong password fails at the credential check, before any hook runs.
    const wrong = await anon().auth.signInWithPassword({ email, password: password() });
    assert.match(wrong.error?.message ?? "", /Invalid login credentials/);

    // The attacker's password passes the credential check (the hook's message is only reachable after
    // it) and is then refused by the Custom Access Token hook: without the hook this was a takeover.
    const { data, error } = await anon().auth.signInWithPassword({ email, password: attackerPassword });
    assert.equal(data.session, null);
    assert.ok(error, "password sign-in must fail");
    assert.match(error.message, /Password sign-in is not available/);
  });

  test("a confirmed account with a password set by the service role still cannot sign in by password", async () => {
    const email = testEmail("pw-confirmed");
    const pw = password();
    const { data, error } = await service().auth.admin.createUser({ email, password: pw, email_confirm: true });
    assert.equal(error, null);
    created.push(data.user.id);
    const res = await anon().auth.signInWithPassword({ email, password: pw });
    assert.equal(res.data.session, null);
    assert.match(res.error?.message ?? "", /Password sign-in is not available/);
  });

  test("email-link sessions and their refresh still work with the hook on", async () => {
    const user = await createUser(testEmail("hook-ok"));
    created.push(user.id);
    const client = await signIn(user.email);
    const { data, error } = await client.auth.refreshSession();
    assert.equal(error, null);
    assert.ok(data.session?.access_token);
  });

  test("an administrator at aal1 cannot add a second authenticator to step up", async () => {
    const { user, secret } = await signInAdmin(testEmail("mfa-admin"));
    created.push(user.id);
    // A fresh email-link sign-in: aal1, while the account has one verified TOTP factor.
    const aal1 = await signIn(user.email);
    const { data: level } = await aal1.auth.mfa.getAuthenticatorAssuranceLevel();
    assert.equal(level.currentLevel, "aal1");
    assert.equal(level.nextLevel, "aal2");

    const { data: second, error } = await aal1.auth.mfa.enroll({ factorType: "totp", friendlyName: "attacker" });
    if (error) {
      assert.match(error.message, /AAL2|aal2|assurance/i, `unexpected enrol refusal: ${error.message}`);
    } else {
      // If enrolment were allowed, verifying it would be an MFA bypass: prove it is not.
      const { error: verifyError } = await aal1.auth.mfa.challengeAndVerify({ factorId: second.id, code: totp(second.totp.secret) });
      assert.ok(verifyError, "verifying a second factor from an aal1 session must fail");
    }
    // The genuine factor still steps the session up.
    const { data: factors } = await aal1.auth.mfa.listFactors();
    const verified = factors.all.find((f) => f.status === "verified");
    const { error: stepUp } = await aal1.auth.mfa.challengeAndVerify({ factorId: verified.id, code: totp(secret) });
    assert.equal(stepUp, null);
  });
  test("proving the inbox ends every other session, as the sign-in callback does", async () => {
    // A post-checkout sign-in: the account is marked unproven and the session belongs to whoever paid.
    const user = await createUser(testEmail("prove"));
    created.push(user.id);
    await service().auth.admin.updateUserById(user.id, { app_metadata: { cb_inbox_unproven: true } });
    const stranger = await signIn(user.email);
    // The owner signs in by email link; src/app/auth/callback/route.ts then signs out the others.
    const owner = await signIn(user.email);
    const { error } = await owner.auth.signOut({ scope: "others" });
    assert.equal(error, null);

    const refreshed = await stranger.auth.refreshSession();
    assert.ok(refreshed.error, "the stranger's session can no longer be renewed");
    const { error: userError } = await stranger.auth.getUser();
    assert.ok(userError, "the server's getUser() check refuses the stranger's access token at once");
    const { data: still } = await owner.auth.getUser();
    assert.equal(still.user.id, user.id, "the owner's own session continues");
  });

  test("adding an administrator ends the account's existing sessions", async () => {
    const { client: admin, user: adminUser } = await signInAdmin(testEmail("granter"));
    created.push(adminUser.id);
    const target = await createUser(testEmail("grantee"));
    created.push(target.id);
    const old = await signIn(target.email);

    const { data, error } = await admin.rpc("admin_grant", { p_email: target.email });
    assert.equal(error, null);
    assert.equal(data, "added");
    assert.ok((await old.auth.refreshSession()).error, "a session opened before the grant cannot be renewed");
    assert.ok((await old.auth.getUser()).error, "nor used with the server's getUser() check");

    // Only the service role may end someone's sessions directly.
    for (const client of [anon(), admin]) {
      const { error: denied } = await client.rpc("revoke_user_sessions", { p_user_id: target.id });
      assert.ok(denied, "browser roles cannot call revoke_user_sessions");
    }
  });

  test("is_admin() refuses a listed administrator whose inbox is unproven, even at aal2", async () => {
    const { client, user } = await signInAdmin(testEmail("unproven-admin"));
    created.push(user.id);
    assert.equal((await client.rpc("is_admin")).data, true);
    await service().auth.admin.updateUserById(user.id, { app_metadata: { cb_inbox_unproven: true } });
    assert.equal((await client.rpc("is_admin")).data, false);
  });

  test("a client inserting messages straight through the API meets the portal's limit", async () => {
    const user = await createUser(testEmail("spam"));
    created.push(user.id);
    await createCustomer(user);
    const client = await signIn(user.email);
    const row = { customer_id: user.id, author_kind: "client", author_id: user.id, body: "hello" };
    for (let i = 0; i < 20; i++) {
      const { error } = await client.from("customer_messages").insert(row);
      assert.equal(error, null, `message ${i + 1}`);
    }
    const { error } = await client.from("customer_messages").insert(row);
    assert.equal(error?.code, "54000", "the 21st message in ten minutes is refused");
    // The team can still reply in that thread.
    const { error: teamError } = await service()
      .from("customer_messages")
      .insert({ customer_id: user.id, author_kind: "team", author_id: null, body: "reply" });
    assert.equal(teamError, null);
  });

  test("profile fields a client edits are checked in the database; the webhook's writes are not refused", async () => {
    const user = await createUser(testEmail("profile"));
    created.push(user.id);
    await createCustomer(user);
    const client = await signIn(user.email);
    for (const website of ["javascript:alert(1)", "data:text/html,x", "a b.com"]) {
      const { error } = await client.rpc("update_own_customer_profile", { p_full_name: "A", p_company_name: "B", p_phone: null, p_website: website });
      assert.equal(error?.code, "22023", website);
    }
    const { error: badPhone } = await client.rpc("update_own_customer_profile", { p_full_name: "A", p_company_name: "B", p_phone: "call me", p_website: null });
    assert.equal(badPhone?.code, "22023");
    const { data: ok, error: okError } = await client.rpc("update_own_customer_profile", { p_full_name: "A", p_company_name: "B", p_phone: "+44 20 7946 0000", p_website: "example.com" });
    assert.equal(okError, null);
    assert.equal(ok, true);
    // The Stripe webhook (service role) must still store a checkout's free-text fields: a table
    // constraint here would leave a paying customer without an account.
    const { error: webhookWrite } = await service().from("customers").update({ phone: "call me on Tuesday", website: "our site" }).eq("id", user.id);
    assert.equal(webhookWrite, null);
  });

  test("anonymous visitors read the price list and nothing about clients", async () => {
    const { data: plans, error: plansError } = await anon().from("plans").select("id").limit(1);
    assert.equal(plansError, null);
    assert.ok(Array.isArray(plans));
    for (const table of ["customers", "customer_updates", "customer_progress_items", "customer_sprint_items"]) {
      const { error } = await anon().from(table).select("*").limit(1);
      assert.equal(error?.code, "42501", table);
    }
  });

  test("an administrator who is also a client marks their own thread read as its client", async () => {
    const { client, user } = await signInAdmin(testEmail("admin-client"));
    created.push(user.id);
    await createCustomer(user);
    const { error } = await service().from("customer_messages").insert({ customer_id: user.id, author_kind: "team", author_id: null, body: "for you" });
    assert.equal(error, null);
    const { data: marked } = await client.rpc("mark_messages_read", { p_customer_id: user.id });
    assert.equal(marked, 1);
  });
  test("parallel inserts cannot slip past the client-message limit", async () => {
    const user = await createUser(testEmail("race"));
    created.push(user.id);
    await createCustomer(user);
    const client = await signIn(user.email);
    const row = { customer_id: user.id, author_kind: "client", author_id: user.id, body: "burst" };
    const results = await Promise.all(Array.from({ length: 40 }, () => client.from("customer_messages").insert(row)));
    const accepted = results.filter((r) => !r.error).length;
    assert.equal(accepted, 20, `accepted ${accepted} of 40 parallel inserts`);
  });

  test("adding an administrator also removes any authenticator set up before the grant", async () => {
    const { client: admin, user: adminUser } = await signInAdmin(testEmail("granter2"));
    created.push(adminUser.id);
    const target = await createUser(testEmail("grantee2"));
    created.push(target.id);
    // Someone holding a session on the account enrols and verifies their own TOTP factor.
    const holder = await signIn(target.email);
    const { data: factor } = await holder.auth.mfa.enroll({ factorType: "totp" });
    const { error: verifyError } = await holder.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) });
    assert.equal(verifyError, null);

    assert.equal((await admin.rpc("admin_grant", { p_email: target.email })).data, "added");
    const { data: after } = await service().auth.admin.mfa.listFactors({ userId: target.id });
    assert.equal(after.factors.length, 0, "the grant leaves no factor behind");
  });
  test("an administrator's token loses admin rights the moment its session ends, not when it expires", async () => {
    const { client, user } = await signInAdmin(testEmail("stale-admin"));
    created.push(user.id);
    const { data: { session } } = await client.auth.getSession();
    // The same access token, used straight against the API (as a stolen or stale token would be).
    const isAdminWith = async (token) => {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/is_admin`, {
        method: "POST",
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(res.status, 200);
      return res.json();
    };
    assert.equal(await isAdminWith(session.access_token), true);
    // Sessions end (sign out everywhere, admin_grant/revoke_user_sessions, or the owner proving the inbox).
    const { error } = await service().rpc("revoke_user_sessions", { p_user_id: user.id });
    assert.equal(error, null);
    const data = await isAdminWith(session.access_token);
    assert.equal(data, false, "a token whose session is gone is not an administrator");
  });

  test("proving the inbox removes authenticators set up from the unproven sessions (callback steps)", async () => {
    const user = await createUser(testEmail("prove-mfa"));
    created.push(user.id);
    const admin = service();
    await admin.auth.admin.updateUserById(user.id, { app_metadata: { cb_inbox_unproven: true } });
    const stranger = await signIn(user.email);
    const { data: factor } = await stranger.auth.mfa.enroll({ factorType: "totp" });
    assert.equal((await stranger.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) })).error, null);

    // The steps of proveInbox in src/app/auth/callback/route.ts, in order.
    const owner = await signIn(user.email);
    assert.equal((await owner.auth.signOut({ scope: "others" })).error, null);
    const { data: listed, error: listError } = await admin.auth.admin.mfa.listFactors({ userId: user.id });
    assert.equal(listError, null);
    assert.equal(listed.factors.length, 1);
    for (const f of listed.factors) assert.equal((await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: user.id })).error, null);
    await admin.auth.admin.updateUserById(user.id, { app_metadata: { cb_inbox_unproven: null } });

    const { data: after } = await admin.auth.admin.mfa.listFactors({ userId: user.id });
    assert.equal(after.factors.length, 0);
    await owner.auth.refreshSession();
    const { data: level } = await owner.auth.mfa.getAuthenticatorAssuranceLevel();
    assert.equal(level.nextLevel, "aal1", "the owner is not asked for the stranger's authenticator");
  });
});
