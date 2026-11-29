// Row Level Security for the CRM and client portal (migration 20261125120000), against a LOCAL
// Supabase stack with real sessions: two clients, an administrator at aal2 and one at aal1.
//   set -a; eval "$(supabase status -o env | sed 's/^API_URL=/NEXT_PUBLIC_SUPABASE_URL=/; s/^ANON_KEY=/NEXT_PUBLIC_SUPABASE_ANON_KEY=/; s/^SERVICE_ROLE_KEY=/SUPABASE_SERVICE_ROLE_KEY=/')"; set +a
//   node --test tests/db/portal-rls.test.mjs
// Skips itself unless the Supabase URL is loopback.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { anon, createCustomer, createUser, deleteUsers, localSkipReason, service, signIn, signInAdmin, testEmail } from "../support/local-supabase.mjs";

const skip = localSkipReason();

describe("CRM and portal RLS", { skip: skip ?? false }, () => {
  const created = [];
  let alice, bob, admin, adminAal1, aliceId, bobId;

  before(async () => {
    const a = await createUser(testEmail("rls-alice"));
    const b = await createUser(testEmail("rls-bob"));
    created.push(a.id, b.id);
    aliceId = a.id;
    bobId = b.id;
    await createCustomer(a);
    await createCustomer(b, { company_name: "Bob Ltd test" });
    alice = await signIn(a.email);
    bob = await signIn(b.email);

    const adminEmail = testEmail("rls-admin");
    const signedIn = await signInAdmin(adminEmail);
    admin = signedIn.client;
    created.push(signedIn.user.id);
    // Same administrator, fresh sign-in without the MFA step: aal1.
    adminAal1 = await signIn(adminEmail);
  });

  after(async () => {
    await deleteUsers(created);
  });

  test("a client writes and reads only their own messages", async () => {
    const own = await alice.from("customer_messages").insert({ customer_id: aliceId, author_kind: "client", author_id: aliceId, body: "Hello from Alice" });
    assert.equal(own.error, null);

    const forged = await alice.from("customer_messages").insert({ customer_id: bobId, author_kind: "client", author_id: aliceId, body: "spoof" });
    assert.ok(forged.error, "writing into another customer's thread must fail");

    const asTeam = await alice.from("customer_messages").insert({ customer_id: aliceId, author_kind: "team", author_id: aliceId, body: "fake reply" });
    assert.ok(asTeam.error, "a client cannot post as the team");

    const preRead = await alice.from("customer_messages").insert({ customer_id: aliceId, author_kind: "client", author_id: aliceId, body: "x", read_at: new Date().toISOString() });
    assert.ok(preRead.error, "read_at is not client-writable");

    const { data: bobView } = await bob.from("customer_messages").select("id").eq("customer_id", aliceId);
    assert.deepEqual(bobView, [], "Bob cannot see Alice's messages");
  });

  test("an administrator at aal2 replies; at aal1 sees nothing", async () => {
    const { data: me } = await admin.auth.getUser();
    const reply = await admin.from("customer_messages").insert({ customer_id: aliceId, author_kind: "team", author_id: me.user.id, body: "Reply from the team" });
    assert.equal(reply.error, null);

    const { data: all } = await admin.from("customer_messages").select("id").eq("customer_id", aliceId);
    assert.equal(all.length, 2);

    const { data: weak } = await adminAal1.from("customer_messages").select("id");
    assert.deepEqual(weak, [], "aal1 admin session reads nothing");
    const weakWrite = await adminAal1.from("customer_messages").insert({ customer_id: aliceId, author_kind: "team", author_id: me.user.id, body: "no mfa" });
    assert.ok(weakWrite.error, "aal1 admin session cannot write");
  });

  test("read tracking only marks the other side's messages", async () => {
    const { data: marked } = await alice.rpc("mark_messages_read", { p_customer_id: aliceId });
    assert.equal(marked, 1, "Alice marks the one team reply");
    const { data: none } = await bob.rpc("mark_messages_read", { p_customer_id: aliceId });
    assert.equal(none, 0, "Bob cannot mark Alice's thread");
    const { data: adminMarked } = await admin.rpc("mark_messages_read", { p_customer_id: aliceId });
    assert.equal(adminMarked, 1, "the admin marks Alice's own message");
  });

  test("internal notes and enquiries are admin-only", async () => {
    const { data: me } = await admin.auth.getUser();
    assert.equal((await admin.from("customer_notes").insert({ customer_id: aliceId, author_id: me.user.id, body: "VIP" })).error, null);
    assert.deepEqual((await alice.from("customer_notes").select("id")).data, []);
    assert.ok((await alice.from("customer_notes").insert({ customer_id: aliceId, body: "self note" })).error);

    const { data: enquiry, error } = await service()
      .from("enquiries")
      .insert({ name: "Lead", email: "lead@example.test", message: "Hi" })
      .select("id")
      .single();
    assert.equal(error, null);
    try {
      assert.deepEqual((await alice.from("enquiries").select("id").eq("id", enquiry.id)).data, []);
      assert.deepEqual((await anon().from("enquiries").select("id")).data ?? [], []);
      assert.ok((await anon().from("enquiries").insert({ name: "x", email: "x@y.z", message: "spam" })).error, "anon cannot insert leads");
      const upd = await admin.from("enquiries").update({ status: "contacted" }).eq("id", enquiry.id).select("status").single();
      assert.equal(upd.data?.status, "contacted");
      const badStage = await admin.from("enquiries").update({ status: "bogus" }).eq("id", enquiry.id);
      assert.ok(badStage.error, "stage is constrained");
    } finally {
      await service().from("enquiries").delete().eq("id", enquiry.id);
    }
  });

  test("updates: a client reads and marks their own, never writes", async () => {
    assert.equal((await admin.from("customer_updates").insert({ customer_id: aliceId, title: "Report", body: "Body", kind: "report", link_url: "https://example.com/r" })).error, null);
    assert.ok((await admin.from("customer_updates").insert({ customer_id: aliceId, title: "x", body: "y", link_url: "javascript:alert(1)" })).error, "non-https links refused");
    assert.ok((await alice.from("customer_updates").insert({ customer_id: aliceId, title: "x", body: "y" })).error);

    const { data: tampered } = await alice.from("customer_updates").update({ title: "hacked" }).eq("customer_id", aliceId).select("id");
    assert.ok(!tampered || tampered.length === 0, "a client cannot edit updates");

    assert.equal((await alice.rpc("mark_updates_read")).data, 1);
    assert.equal((await bob.from("customer_updates").select("id").eq("customer_id", aliceId)).data.length, 0);
  });

  test("profile: a client edits contact fields only, through the function", async () => {
    assert.equal((await alice.rpc("update_own_customer_profile", { p_full_name: "Alice A", p_company_name: "Alice Co", p_phone: "+44 20 7946 0000", p_website: "alice.example" })).data, true);
    const { data: row } = await alice.from("customers").select("full_name, company_name, status").eq("id", aliceId).single();
    assert.equal(row.full_name, "Alice A");
    assert.equal(row.status, "active");

    const direct = await alice.from("customers").update({ status: "active", plan_id: "scale" }).eq("id", aliceId).select("id");
    assert.ok(direct.error || direct.data.length === 0, "no direct customer updates");
    const long = await alice.rpc("update_own_customer_profile", { p_full_name: "x".repeat(500), p_company_name: "", p_phone: "", p_website: "" });
    assert.ok(long.error, "length checked");
    assert.equal((await anon().rpc("update_own_customer_profile", { p_full_name: "x", p_company_name: "", p_phone: "", p_website: "" })).data ?? false, false);
  });

  test("administrators are managed only through the admin functions", async () => {
    // Non-admins and an admin without MFA are refused outright.
    for (const [who, client] of [["client", alice], ["aal1 admin", adminAal1], ["anon", anon()]]) {
      const { error } = await client.rpc("admin_grant", { p_email: "x@example.test" });
      assert.ok(error, `${who} cannot grant`);
      assert.ok((await client.rpc("admin_list")).error, `${who} cannot list`);
    }
    assert.ok((await alice.from("admin_users").insert({ user_id: aliceId })).error, "no direct writes to admin_users");

    // Unknown and unconfirmed accounts can't be made administrators.
    assert.equal((await admin.rpc("admin_grant", { p_email: "nobody-here@example.test" })).data, "no_account");
    const unconfirmed = await service().auth.admin.createUser({ email: testEmail("rls-unconfirmed"), email_confirm: false });
    created.push(unconfirmed.data.user.id);
    assert.equal((await admin.rpc("admin_grant", { p_email: unconfirmed.data.user.email })).data, "unproven");

    // Grant Bob, see him listed (MFA pending), and the change audited.
    const { data: bobUser } = await service().auth.admin.getUserById(bobId);
    assert.equal((await admin.rpc("admin_grant", { p_email: bobUser.user.email.toUpperCase() })).data, "added");
    assert.equal((await admin.rpc("admin_grant", { p_email: bobUser.user.email })).data, "already");
    const listed = (await admin.rpc("admin_list")).data.find((row) => row.user_id === bobId);
    assert.equal(listed?.has_mfa, false);
    const { data: auditRows } = await admin.from("admin_audit").select("action, target_email").eq("target_id", bobId);
    assert.deepEqual(auditRows, [{ action: "grant", target_email: bobUser.user.email }]);
    // Bob is listed but still at aal1: he gets nothing until he sets up MFA.
    assert.deepEqual((await bob.from("enquiries").select("id")).data, []);

    // Nobody removes themselves; the last administrator stays.
    const { data: me } = await admin.auth.getUser();
    assert.equal((await admin.rpc("admin_revoke", { p_user_id: me.user.id })).data, "self");
    assert.equal((await admin.rpc("admin_revoke", { p_user_id: bobId })).data, "removed");
    assert.equal((await admin.rpc("admin_revoke", { p_user_id: bobId })).data, "not_admin");
    assert.equal((await alice.from("admin_audit").select("id")).data.length, 0, "clients can't read the audit");
  });

  test("an administrator edits contact details but not billing ids", async () => {
    const ok = await admin.from("customers").update({ company_name: "Renamed", country: "UK" }).eq("id", bobId).select("company_name").single();
    assert.equal(ok.data?.company_name, "Renamed");
    const stripe = await admin.from("customers").update({ stripe_customer_id: "cus_evil" }).eq("id", bobId);
    assert.ok(stripe.error, "stripe ids are not admin-writable");
  });
});
