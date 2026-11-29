import { formatDateTime } from "@/lib/portal/format";
import { cn } from "@/lib/utils";

export interface ThreadMessage {
  id: string;
  author_kind: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

/**
 * A conversation, oldest first. `viewer` decides which side is "you": the client sees their own
 * messages on the right; the team sees theirs on the right.
 */
export function MessageThread({
  messages,
  viewer,
  clientName,
  emptyText,
}: {
  messages: ThreadMessage[];
  viewer: "client" | "team";
  clientName: string;
  emptyText: string;
}) {
  if (messages.length === 0) {
    return <p className="px-5 py-8 text-small text-pretty text-ink-muted sm:px-6">{emptyText}</p>;
  }
  return (
    <ol className="space-y-4 px-5 py-5 sm:px-6" aria-label="Messages, oldest first">
      {messages.map((message) => {
        const mine = message.author_kind === viewer;
        const author = message.author_kind === "team" ? (viewer === "team" ? "You (team)" : "Chinvat Bridge") : viewer === "client" ? "You" : clientName;
        return (
          <li key={message.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
            <article
              className={cn(
                "max-w-[min(36rem,90%)] rounded-[2px] border px-4 py-3",
                mine ? "border-ink/15 bg-ink/[0.04]" : "border-line bg-paper-raised",
              )}
            >
              <header className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-small">
                <span className="font-medium text-ink">{author}</span>
                <time dateTime={message.created_at} className="text-ink-muted">
                  {formatDateTime(message.created_at)}
                </time>
                {mine && message.read_at ? <span className="text-ink-muted">Read</span> : null}
              </header>
              <p className="mt-1.5 text-body whitespace-pre-line text-pretty break-words text-ink-soft">{message.body}</p>
            </article>
          </li>
        );
      })}
    </ol>
  );
}
