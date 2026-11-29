"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { getSiteOrigin } from "@/lib/site-origin";
import { fail, ok, type ActionResult } from "@/lib/portal/action-result";
import { UPDATE_KIND_LABELS, progressLabels, safeHttpsUrl } from "@/lib/portal/format";
import { notifyClientOfReply, notifyClientOfUpdate } from "@/lib/portal/notify";
import {
  customerDetailsSchema,
  enquirySchema,
  firstIssue,
  formFields,
  noteSchema,
  progressSchema,
  recordRefSchema,
  sprintSchema,
  teamMessageSchema,
  updateSchema,
} from "@/lib/portal/validate";

/*
 * Every action calls requireAdmin() itself and writes through the admin's own session client, so
 * Row Level Security (public.is_admin(), which also requires MFA) checks each write again. No
 * service-role key is used here. Each returns an ActionResult for the form's status line.
 */

const NOT_ADMIN = fail("Your admin session has ended. Sign in again (with your authenticator) to continue.");

function revalidateCustomer(customerId: string) {
  revalidatePath(`/admin/customers/${customerId}`);
  revalidatePath("/admin", "layout");
  revalidatePath("/dashboard", "layout");
}

function failed(action: string, code: string | undefined, message = "That didn't save. Please try again."): ActionResult {
  console.error(`[admin] ${action} failed (code=${code ?? "unknown"})`);
  return fail(message);
}

async function customerContact(supabase: NonNullable<Awaited<ReturnType<typeof requireAdmin>>>["supabase"], id: string) {
  const { data } = await supabase.from("customers").select("email, full_name, company_name").eq("id", id).maybeSingle();
  return data;
}

export async function updateCustomerDetails(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const parsed = customerDetailsSchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;

  const { error, count } = await admin.supabase
    .from("customers")
    .update(
      {
        status: v.status,
        practice_lead: v.practiceLead,
        next_billing_date: v.nextBillingDate,
        full_name: v.fullName,
        company_name: v.companyName,
        phone: v.phone,
        website: v.website,
        country: v.country,
        target_market: v.targetMarket,
      },
      { count: "exact" },
    )
    .eq("id", v.customerId);
  if (error) return failed("updateCustomerDetails", error.code);
  if (!count) return fail("That customer no longer exists.");

  revalidateCustomer(v.customerId);
  return ok("Customer details saved.");
}

export async function upsertProgressItem(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const parsed = progressSchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  const labels = progressLabels(v.totalSteps, v.completedSteps);

  const row = {
    customer_id: v.customerId,
    label: v.label,
    status_label: labels.statusLabel,
    percent_label: labels.percentLabel,
    total_steps: labels.total,
    completed_steps: labels.completed,
    note: v.note,
    sort_order: v.sortOrder,
  };
  const { error } = v.id
    ? await admin.supabase.from("customer_progress_items").update(row).eq("id", v.id).eq("customer_id", v.customerId)
    : await admin.supabase.from("customer_progress_items").insert(row);
  if (error) return failed("upsertProgressItem", error.code);

  revalidateCustomer(v.customerId);
  return ok(v.id ? "Progress saved." : "Progress item added.");
}

export async function deleteProgressItem(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  return deleteRecord("customer_progress_items", "Progress item deleted.", formData);
}

export async function upsertSprintItem(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const parsed = sprintSchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;

  const row = {
    customer_id: v.customerId,
    title: v.title,
    detail: v.detail,
    status: v.status,
    item_date: v.itemDate,
    sort_order: v.sortOrder,
  };
  const { error } = v.id
    ? await admin.supabase.from("customer_sprint_items").update(row).eq("id", v.id).eq("customer_id", v.customerId)
    : await admin.supabase.from("customer_sprint_items").insert(row);
  if (error) return failed("upsertSprintItem", error.code);

  revalidateCustomer(v.customerId);
  return ok(v.id ? "Sprint item saved." : "Sprint item added.");
}

export async function deleteSprintItem(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  return deleteRecord("customer_sprint_items", "Sprint item deleted.", formData);
}

export async function addCustomerUpdate(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const parsed = updateSchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;

  const { error } = await admin.supabase.from("customer_updates").insert({
    customer_id: v.customerId,
    title: v.title,
    body: v.body,
    kind: v.kind,
    link_url: safeHttpsUrl(v.linkUrl),
  });
  if (error) return failed("addCustomerUpdate", error.code);

  const customer = v.notify ? await customerContact(admin.supabase, v.customerId) : null;
  if (customer) notifyClientOfUpdate(customer, v.title, UPDATE_KIND_LABELS[v.kind], await getSiteOrigin());

  revalidateCustomer(v.customerId);
  return ok(customer ? "Posted, and the client has been emailed." : "Posted to the client's portal.");
}

export async function deleteCustomerUpdate(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  return deleteRecord("customer_updates", "Update deleted.", formData);
}

export async function sendTeamMessage(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const parsed = teamMessageSchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;

  const { error } = await admin.supabase.from("customer_messages").insert({
    customer_id: v.customerId,
    author_kind: "team",
    author_id: admin.user.id,
    body: v.body,
  });
  if (error) return failed("sendTeamMessage", error.code, "Your reply wasn't sent. Please try again.");

  // Replying means the client's messages have been read.
  await admin.supabase.rpc("mark_messages_read", { p_customer_id: v.customerId });

  const customer = v.notify ? await customerContact(admin.supabase, v.customerId) : null;
  if (customer) notifyClientOfReply(customer, await getSiteOrigin());

  revalidateCustomer(v.customerId);
  return ok(customer ? "Reply sent, and the client has been emailed." : "Reply sent.");
}

/** Marks a client's messages as read (opening their record does this). */
export async function markCustomerMessagesRead(customerId: string): Promise<void> {
  const admin = await requireAdmin();
  if (!admin || !/^[0-9a-f-]{36}$/i.test(customerId)) return;
  const { data, error } = await admin.supabase.rpc("mark_messages_read", { p_customer_id: customerId });
  if (error) console.error(`[admin] mark messages read failed (code=${error.code ?? "unknown"})`);
  if (data) revalidatePath("/admin", "layout");
}

export async function addCustomerNote(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const parsed = noteSchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));

  const { error } = await admin.supabase
    .from("customer_notes")
    .insert({ customer_id: parsed.data.customerId, author_id: admin.user.id, body: parsed.data.body });
  if (error) return failed("addCustomerNote", error.code);

  revalidatePath(`/admin/customers/${parsed.data.customerId}`);
  return ok("Note added.");
}

export async function deleteCustomerNote(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  return deleteRecord("customer_notes", "Note deleted.", formData);
}

export async function updateEnquiry(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const parsed = enquirySchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));

  const { error, count } = await admin.supabase
    .from("enquiries")
    .update({ status: parsed.data.status, notes: parsed.data.notes }, { count: "exact" })
    .eq("id", parsed.data.id);
  if (error) return failed("updateEnquiry", error.code);
  if (!count) return fail("That enquiry no longer exists.");

  revalidatePath("/admin", "layout");
  return ok("Enquiry saved.");
}

type CustomerTable = "customer_progress_items" | "customer_sprint_items" | "customer_updates" | "customer_notes";

async function deleteRecord(table: CustomerTable, message: string, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const parsed = recordRefSchema.safeParse(formFields(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));

  const { error, count } = await admin.supabase
    .from(table)
    .delete({ count: "exact" })
    .eq("id", parsed.data.id)
    .eq("customer_id", parsed.data.customerId);
  if (error) return failed(`delete ${table}`, error.code, "That wasn't deleted. Please try again.");
  if (!count) return fail("It had already been deleted.");

  revalidateCustomer(parsed.data.customerId);
  return ok(message);
}

const GRANT_MESSAGES: Record<string, ActionResult> = {
  added: ok("Added. They'll set up their authenticator the next time they open /admin."),
  already: fail("That account is already an administrator."),
  no_account: fail("No account uses that email yet. Ask them to sign in once at /login, then add them."),
  unproven: fail("That account hasn't confirmed its email yet. Ask them to sign in once by email link or Google."),
};

const REVOKE_MESSAGES: Record<string, ActionResult> = {
  removed: ok("Administrator removed."),
  not_admin: fail("They weren't an administrator."),
  self: fail("You can't remove yourself. Ask another administrator."),
  last: fail("You can't remove the last administrator."),
};

/** Adds an administrator by email (public.admin_grant re-checks the caller and the account). */
export async function grantAdmin(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return fail("Enter a valid email address.");

  const { data, error } = await admin.supabase.rpc("admin_grant", { p_email: email });
  if (error) return failed("grantAdmin", error.code, "That didn't work. Please try again.");
  revalidatePath("/admin/team");
  return GRANT_MESSAGES[data] ?? fail("That didn't work. Please try again.");
}

/** Removes an administrator (never yourself, never the last one). */
export async function revokeAdmin(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return NOT_ADMIN;
  const userId = String(formData.get("userId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return fail("Unknown administrator.");

  const { data, error } = await admin.supabase.rpc("admin_revoke", { p_user_id: userId });
  if (error) return failed("revokeAdmin", error.code, "That didn't work. Please try again.");
  revalidatePath("/admin/team");
  return REVOKE_MESSAGES[data] ?? fail("That didn't work. Please try again.");
}
