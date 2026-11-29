import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { getPlanById, type PricingPlan } from "@/data/pricing";

export type Customer = Database["public"]["Tables"]["customers"]["Row"];

export interface PortalContext {
  user: User;
  supabase: SupabaseClient<Database>;
  /** null when the signed-in account has no subscription row (yet). */
  customer: Customer | null;
  plan: PricingPlan | undefined;
  unread: { messages: number; updates: number };
}

/**
 * The signed-in client, their customer row and plan, and unread counts: read once per request and
 * shared by the portal layout and pages (React cache). Redirects to /login without a session.
 * Every read runs under the client's own session, so Row Level Security limits it to their rows.
 */
export const getPortalContext = cache(async (): Promise<PortalContext> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: customer, error } = await supabase.from("customers").select("*").eq("id", user.id).maybeSingle();
  if (error) {
    console.error(`[portal] customer read failed (code=${error.code ?? "unknown"})`);
    throw new Error("Your account could not be loaded. Please try again.");
  }
  if (!customer) return { user, supabase, customer: null, plan: undefined, unread: { messages: 0, updates: 0 } };

  const [plan, messages, updates] = await Promise.all([
    getPlanById(customer.plan_id),
    supabase
      .from("customer_messages")
      .select("id", { count: "exact", head: true })
      .eq("customer_id", customer.id)
      .eq("author_kind", "team")
      .is("read_at", null),
    supabase
      .from("customer_updates")
      .select("id", { count: "exact", head: true })
      .eq("customer_id", customer.id)
      .is("read_at", null),
  ]);

  return {
    user,
    supabase,
    customer,
    plan,
    unread: { messages: messages.count ?? 0, updates: updates.count ?? 0 },
  };
});

/** For pages that need a subscription: the context with a non-null customer, else back to the overview. */
export async function requireCustomer(): Promise<PortalContext & { customer: Customer }> {
  const context = await getPortalContext();
  if (!context.customer) redirect("/dashboard");
  return context as PortalContext & { customer: Customer };
}
