// Test helpers for a LOCAL Supabase stack (`supabase start`): real users, real sessions, real RLS.
// Refuses to run against anything but a loopback URL, so a test can never touch a hosted project.
import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

/** null when the environment points at a local stack; otherwise the reason tests are skipped. */
export function localSkipReason() {
  if (!SUPABASE_URL || !ANON || !SERVICE) return "local Supabase env not set (source the output of `supabase status -o env`)";
  const host = new URL(SUPABASE_URL).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) return `refusing non-local Supabase (${host})`;
  return null;
}

const opts = { auth: { autoRefreshToken: false, persistSession: false } };
export const service = () => createClient(SUPABASE_URL, SERVICE, opts);
export const anon = () => createClient(SUPABASE_URL, ANON, opts);

export const testEmail = (tag) => `${tag}-${randomUUID().slice(0, 8)}@example.test`;

/** Creates a confirmed auth user. */
export async function createUser(email) {
  const { data, error } = await service().auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  return data.user;
}

/** A signed-in client for `email`, through a real magic-link token (no password involved). */
export async function signIn(email) {
  const { data, error } = await service().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const client = anon();
  const { error: verifyError } = await client.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: "magiclink" });
  if (verifyError) throw verifyError;
  return client;
}

/** A customer row for an auth user (what the Stripe webhook creates). */
export async function createCustomer(user, extra = {}) {
  const { error } = await service()
    .from("customers")
    .insert({ id: user.id, email: user.email, plan_id: "growth", status: "active", company_name: "Test Co", full_name: "Test Person", ...extra });
  if (error) throw error;
}

/** Base32 (RFC 4648) to bytes. */
function base32(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s), as authenticator apps compute it. */
export function totp(secret, now = Date.now()) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const hmac = createHmac("sha1", base32(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, "0");
}

/** An administrator's client at aal2: admin_users row, TOTP enrolled and verified. */
export async function signInAdmin(email) {
  const user = await createUser(email);
  const { error } = await service().from("admin_users").insert({ user_id: user.id });
  if (error) throw error;
  const client = await signIn(email);
  const { data: factor, error: enrolError } = await client.auth.mfa.enroll({ factorType: "totp" });
  if (enrolError) throw enrolError;
  const { error: verifyError } = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) });
  if (verifyError) throw verifyError;
  return { client, user, secret: factor.totp.secret };
}

/** Removes test users (cascades to their customer rows and portal records). */
export async function deleteUsers(ids) {
  for (const id of ids) await service().auth.admin.deleteUser(id);
}
