#!/usr/bin/env node
/**
 * Manages administrators in public.admin_users from the command line. Day to day, administrators are
 * added and removed at /admin/team; this script is for creating the very first one (or recovering
 * when nobody can sign in). Nothing here reads a list from the environment.
 *
 *   node --env-file=.env.local scripts/db/admins.mjs list
 *   node --env-file=.env.local scripts/db/admins.mjs add you@example.com [--dry-run]
 *   node --env-file=.env.local scripts/db/admins.mjs remove someone@example.com [--dry-run]
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. The same rules as /admin/team apply:
 * the account must exist and have proved its inbox (sign in once by email link or Google first), and
 * the last administrator can't be removed. Every change is written to public.admin_audit (via 'cli').
 * A new administrator sets up MFA at /admin/mfa on their next visit to /admin.
 *
 * Exit codes: 0 done; 1 configuration or database error; 2 refused (no such account, unproven inbox,
 * or it would leave no administrator).
 */
import { createClient } from "@supabase/supabase-js";

const UNPROVEN_INBOX_FLAG = "cb_inbox_unproven";
const [command, rawEmail] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const dryRun = process.argv.includes("--dry-run");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

function fail(message, code = 1) {
  console.error(`admins: ${message}`);
  process.exit(code);
}

if (!["list", "add", "remove"].includes(command ?? "")) fail("usage: admins.mjs list | add <email> | remove <email> [--dry-run]");
if (!url || !serviceKey) fail("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
const email = rawEmail?.trim().toLowerCase();
if (command !== "list" && !email?.includes("@")) fail(`${command} needs an email address`);

const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
console.log(`admins: project ${new URL(url).host}${dryRun ? " (dry run)" : ""}`);

async function findUser(address) {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`could not list users (${error.status ?? "error"})`);
    const match = data.users.find((user) => user.email?.toLowerCase() === address);
    if (match || data.users.length < 200) return match ?? null;
  }
}

async function admins() {
  const { data, error } = await supabase.from("admin_users").select("user_id, created_at, created_by");
  if (error) fail(`could not read admin_users (${error.code ?? "error"})`);
  return data;
}

async function audit(action, user) {
  const { error } = await supabase
    .from("admin_audit")
    .insert({ action, target_id: user.id, target_email: user.email, actor_email: "cli", via: "cli" });
  if (error) console.error(`admins: warning, audit entry not written (${error.code ?? "error"})`);
}

if (command === "list") {
  const rows = await admins();
  for (const row of rows) {
    const { data } = await supabase.auth.admin.getUserById(row.user_id);
    console.log(`  ${data.user?.email ?? row.user_id}  (since ${row.created_at.slice(0, 10)}, added by ${row.created_by})`);
  }
  console.log(`admins: ${rows.length} administrator(s)`);
  process.exit(0);
}

const user = await findUser(email);
if (!user) fail("no account with that email. Sign in once at /login with it, then run this again", 2);

if (command === "add") {
  if (!user.email_confirmed_at || user.app_metadata?.[UNPROVEN_INBOX_FLAG] === true) {
    fail("that account hasn't proved its inbox yet. Sign in once by email link or Google, then run this again", 2);
  }
  if ((await admins()).some((row) => row.user_id === user.id)) {
    console.log("admins: already an administrator");
    process.exit(0);
  }
  if (dryRun) process.exit(0);
  const { error } = await supabase.from("admin_users").insert({ user_id: user.id, created_by: "cli", note: "added with scripts/db/admins.mjs" });
  if (error) fail(`could not add (${error.code ?? "error"})`);
  await audit("grant", user);
  // Sessions opened before the grant (possibly not by the owner) end; the admin signs in afresh.
  const { error: revokeError } = await supabase.rpc("revoke_user_sessions", { p_user_id: user.id });
  if (revokeError) fail(`added, but could not end their existing sessions (${revokeError.code ?? "error"}): sign them out in the dashboard`);
  // Any authenticator set up before the grant goes too: the new administrator enrols their own.
  const { data: factors } = await supabase.auth.admin.mfa.listFactors({ userId: user.id });
  for (const factor of factors?.factors ?? []) {
    const { error: factorError } = await supabase.auth.admin.mfa.deleteFactor({ id: factor.id, userId: user.id });
    if (factorError) fail(`added, but could not remove an existing authenticator (${factorError.code ?? "error"}): remove it in the dashboard`);
  }
  console.log("admins: added and signed out everywhere. They sign in again and set up MFA at /admin/mfa");
} else {
  const rows = await admins();
  if (!rows.some((row) => row.user_id === user.id)) {
    console.log("admins: not an administrator");
    process.exit(0);
  }
  if (rows.length <= 1) fail("refusing to remove the last administrator", 2);
  if (dryRun) process.exit(0);
  const { error } = await supabase.from("admin_users").delete().eq("user_id", user.id);
  if (error) fail(`could not remove (${error.code ?? "error"})`);
  await audit("revoke", user);
  console.log("admins: removed");
}
