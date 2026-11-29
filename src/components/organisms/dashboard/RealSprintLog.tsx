import { Panel } from "@/components/portal/Panel";
import { SprintTable } from "@/components/portal/SprintTable";
import { createClient } from "@/lib/supabase/server";

export async function RealSprintLog({ customerId }: { customerId: string }) {
  const supabase = await createClient();
  const { data: items } = await supabase
    .from("customer_sprint_items")
    .select("*")
    .eq("customer_id", customerId)
    .order("sort_order");

  return (
    <Panel title="Current sprint">
      {!items || items.length === 0 ? (
        <p className="px-5 py-6 text-small text-pretty text-ink-muted sm:px-6">
          The deliverables in your current cycle will appear here once your consultant plans them.
        </p>
      ) : (
        <SprintTable
          rows={items.map((item) => ({
            key: item.id,
            title: item.title,
            detail: item.detail,
            status: item.status,
            date: item.item_date,
          }))}
        />
      )}
    </Panel>
  );
}
