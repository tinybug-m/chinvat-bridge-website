import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/** Unread client messages and untouched enquiries: the admin tabs' badges. Under the admin's own session (RLS). */
export const getAdminCounts = cache(async (supabase: Client) => {
  const [messages, enquiries] = await Promise.all([
    supabase.from("customer_messages").select("id", { count: "exact", head: true }).eq("author_kind", "client").is("read_at", null),
    supabase.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new"),
  ]);
  return { unreadMessages: messages.count ?? 0, newEnquiries: enquiries.count ?? 0 };
});

/** Unread client messages per customer id. */
export async function unreadByCustomer(supabase: Client): Promise<Map<string, number>> {
  const { data } = await supabase.from("customer_messages").select("customer_id").eq("author_kind", "client").is("read_at", null).limit(5000);
  const counts = new Map<string, number>();
  for (const row of data ?? []) counts.set(row.customer_id, (counts.get(row.customer_id) ?? 0) + 1);
  return counts;
}

/** Latest message time per customer id (either side), for "last activity". */
export async function lastMessageByCustomer(supabase: Client): Promise<Map<string, string>> {
  const { data } = await supabase.from("customer_messages").select("customer_id, created_at").order("created_at", { ascending: false }).limit(2000);
  const latest = new Map<string, string>();
  for (const row of data ?? []) if (!latest.has(row.customer_id)) latest.set(row.customer_id, row.created_at);
  return latest;
}
