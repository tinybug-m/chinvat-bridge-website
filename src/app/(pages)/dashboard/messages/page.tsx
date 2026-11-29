import type { Metadata } from "next";
import { Panel } from "@/components/portal/Panel";
import { MessageThread } from "@/components/portal/MessageThread";
import { MarkRead } from "@/components/portal/MarkRead";
import { MessageComposer } from "@/components/portal/MessageComposer";
import { requireCustomer } from "@/lib/portal/server";
import { markClientMessagesRead, sendClientMessage } from "@/actions/portal";

export const metadata: Metadata = {
  title: "Messages · Client Portal",
  robots: { index: false, follow: false },
};

const CALL_REQUEST =
  "I’d like to book a strategy call. Times that suit me:\n\n- \n\nWhat I’d like to cover:\n\n- ";

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { supabase, customer, unread } = await requireCustomer();
  const { topic } = await searchParams;
  const { data: messages, error } = await supabase
    .from("customer_messages")
    .select("id, author_kind, body, created_at, read_at")
    .eq("customer_id", customer.id)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw new Error("Messages could not be loaded.");

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-heading font-medium text-ink">Messages</h1>
        <p className="mt-2 max-w-[40rem] text-small text-pretty text-ink-soft">
          A direct line to your consultant. We reply here and let you know by email, usually within one working day.
        </p>
      </div>
      <MarkRead action={markClientMessagesRead} when={unread.messages > 0} />
      <Panel title="Conversation">
        <MessageThread
          messages={messages ?? []}
          viewer="client"
          clientName="You"
          emptyText="No messages yet. Ask a question, share feedback or request a call below."
        />
        <div className="border-t border-line px-5 py-5 sm:px-6">
          <MessageComposer
            action={sendClientMessage}
            label="Your message"
            submitLabel="Send message"
            defaultValue={topic === "call" ? CALL_REQUEST : undefined}
          />
        </div>
      </Panel>
    </div>
  );
}
