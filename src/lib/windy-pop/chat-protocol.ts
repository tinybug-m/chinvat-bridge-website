// The Windy Pup chat's limits, events and types, shared by the browser and the route. Keep zod out of here: the
// homepage's bundle includes this file, and the schema (chat-schema.ts) is only for the route.

export const MAX_MESSAGE_CHARS = 1500;
export const MAX_MESSAGES = 16;
export const MAX_TOTAL_CHARS = 9000;
export const MAX_BODY_BYTES = 40 * 1024;

/** NDJSON events, one JSON object per line. */
export const EVENT_DELTA = "delta" as const;
export const EVENT_DONE = "done" as const;
export const EVENT_ERROR = "error" as const;
export const EVENT_MOOD = "mood" as const;
export const EVENT_SAY = "say" as const;

/** How the model says it feels about its reply: the dog's face and body follow. */
export const MOODS = ["neutral", "happy", "curious", "sorry", "excited"] as const;
export type Mood = (typeof MOODS)[number];

export const ERROR_CODES = ["not_configured", "rate_limited", "timeout", "blocked", "empty_response", "upstream_error", "network"] as const;
export type WindyErrorCode = (typeof ERROR_CODES)[number];

/** `mood` always arrives once, before the first `delta`. */
export type WindyEvent =
  | { t: typeof EVENT_MOOD; mood: Mood }
  | { t: typeof EVENT_DELTA; text: string }
  /** A piece of the reply to say aloud, sent as soon as it is written. `voice` signs it for /api/windy-pop/speak; `clip` names its recording, if it has one. */
  | { t: typeof EVENT_SAY; text: string; voice: string; clip?: string }
  | { t: typeof EVENT_DONE }
  | { t: typeof EVENT_ERROR; code: WindyErrorCode };

export type ChatMessage = { role: "user" | "assistant"; content: string };

export function trimMessages(msgs: ChatMessage[]): ChatMessage[] {
  let out = msgs.slice(-MAX_MESSAGES);
  const total = () => out.reduce((n, m) => n + m.content.length, 0);
  while (out.length > 1 && total() > MAX_TOTAL_CHARS) out = out.slice(1);
  // The conversation should open with a user turn.
  while (out.length > 1 && out[0].role !== "user") out = out.slice(1);
  return out;
}
