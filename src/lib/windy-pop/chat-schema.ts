// The Windy Pup chat route's request schema. Browser code imports ./chat-protocol.ts instead, so zod stays on the server.
import { z } from "zod";
import { MAX_MESSAGE_CHARS, trimMessages } from "./chat-protocol";

export * from "./chat-protocol";

// No JIT: zod otherwise probes `new Function("")`, which the site's CSP (no 'unsafe-eval', next.config.ts)
// refuses and reports as a violation in the browser. Interpreted parsing is the same, only slower.
z.config({ jitless: true });

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(MAX_MESSAGE_CHARS).refine((s) => s.trim().length > 0, "empty message"),
});

/** Parses and normalises: trims oldest messages past the count and character limits, keeps the last user message. */
export const chatRequestSchema = z
  .object({ messages: z.array(messageSchema).min(1).max(200) })
  .transform((v, ctx) => {
    const msgs = v.messages.map((m) => ({ role: m.role, content: m.content.trim() }));
    if (msgs[msgs.length - 1].role !== "user") {
      ctx.addIssue({ code: "custom", message: "last message must be from the user" });
      return z.NEVER;
    }
    return { messages: trimMessages(msgs) };
  });
