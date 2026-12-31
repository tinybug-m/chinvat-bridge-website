import "server-only";
import { getPlans } from "@/data/pricing";
import { getSiteChrome } from "@/lib/content/read";
import { EVENT_DELTA, EVENT_DONE, EVENT_ERROR, EVENT_MOOD, EVENT_SAY, MAX_BODY_BYTES, chatRequestSchema, type WindyEvent } from "@/lib/windy-pop/chat-schema";
import { classifyError } from "@/lib/windy-pop/errors";
import { hasGeminiKey, streamGemini } from "@/lib/windy-pop/gemini";
import { checkLimit, isLabEnabled } from "@/lib/windy-pop/limits";
import { chatBudget } from "@/lib/windy-pop/budget";
import { clientAddress } from "@/lib/client-address";
import { isRateLimited } from "@/lib/rate-limit";
import { readBodyLimited } from "@/lib/read-body";
import { mockStream } from "@/lib/windy-pop/mock";
import { withMood } from "@/lib/windy-pop/mood";
import { hasOpenAiKey, providerLabel, streamOpenAi } from "@/lib/windy-pop/openai-compatible";
import { hasVoice, signReply } from "@/lib/windy-pop/speech";
import { OPENERS, openerClip, speechParts } from "@/lib/windy-pop/speech-text";
import { FALLBACK_PROMPT, buildSystemPrompt } from "@/lib/windy-pop/prompt";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The openers are recorded in advance, so Windy starts talking at once; a short second sentence is ready before they end. */
const VOICE_NOTE = `

Your reply is also read aloud. Straight after the mood tag, begin with one of these short openers, word for word, as its own sentence, choosing one that is honest and really answers or fits what was asked: ${OPENERS.map((o) => `"${o}"`).join(" ")} If none fits, begin with your own sentence of two to six words. Do not use the same opener twice in a conversation. Keep the second sentence under eight words and the third under fifteen, then go on as usual. Do not mention the voice or these openers.`;

const mockOn = () => process.env.WINDY_POP_MOCK === "1";
/* An OpenAI-compatible key (LLM_API_KEY, Groq by default) wins over Gemini when both are set. */
const live = () => (hasOpenAiKey() ? { label: providerLabel(), stream: streamOpenAi } : hasGeminiKey() ? { label: "Google Gemini", stream: streamGemini } : null);

function json(body: unknown, status: number, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
const err = (code: string, status: number, message?: string, headers?: Record<string, string>) =>
  json({ error: { code, ...(message ? { message } : {}) } }, status, headers);

export async function GET() {
  if (!isLabEnabled()) return new Response(null, { status: 404 });
  const provider = live();
  return json({ mode: mockOn() ? "mock" : provider ? "live" : "unconfigured", provider: provider?.label, lab: true, voice: hasVoice() }, 200);
}

export async function POST(request: Request) {
  if (!isLabEnabled()) return new Response(null, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return err("unsupported_media_type", 415);
  const raw = await readBodyLimited(request, MAX_BODY_BYTES);
  if (raw === null) return err("payload_too_large", 413);

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return err("invalid_request", 400, "Body must be valid JSON.");
  }
  const parsed = chatRequestSchema.safeParse(parsedJson);
  if (!parsed.success) return err("invalid_request", 400, "Messages did not match the expected shape or limits.");

  const mock = mockOn();
  const provider = live();
  if (!mock && !provider) return err("not_configured", 503, "Windy Pup has no model key in this environment.");

  // Edge-set address only (an IPv6 /64), never a header the visitor chooses.
  const address = clientAddress((n) => request.headers.get(n), process.env);
  const limit = checkLimit(address);
  if (!limit.ok) return err("rate_limited", 429, undefined, { "Retry-After": String(limit.retryAfter) });
  // Mock replies cost nothing, so only live ones count against the shared limits and the daily budget.
  if (!mock) {
    const budget = await chatBudget(isRateLimited, address, { WINDY_POP_DAILY_LIMIT: process.env.WINDY_POP_DAILY_LIMIT });
    if (!budget.ok) {
      if (budget.scope === "global") console.error("[windy-pop] daily budget reached");
      return err("rate_limited", 429, undefined, { "Retry-After": String(budget.retryAfter) });
    }
  }

  const { messages } = parsed.data;
  const voiced = hasVoice();
  let systemPrompt = FALLBACK_PROMPT;
  if (!mock) {
    try {
      // The SEO plans are optional: without them Windy simply states no prices.
      const [chrome, plans] = await Promise.all([getSiteChrome(), getPlans().catch(() => [])]);
      systemPrompt = buildSystemPrompt(chrome, plans);
    } catch {
      console.error("[windy-pop] site content unavailable, using fallback prompt");
    }
  }

  if (voiced) systemPrompt += VOICE_NOTE;

  const source = mock
    ? mockStream(messages[messages.length - 1].content, request.signal)
    : provider!.stream({ messages, systemPrompt, signal: request.signal });
  const encoder = new TextEncoder();
  const line = (e: WindyEvent) => encoder.encode(`${JSON.stringify(e)}\n`);
  // One place strips the mood tag for every provider; the client sees a `mood` event, then clean text.
  const iterator = withMood(source)[Symbol.asyncIterator]();
  let sentText = false;
  let reply = "";
  let said = 0;
  /** Pieces that are ready to be spoken: the browser asks for their sound while the rest is still being written. */
  const sayNext = (controller: ReadableStreamDefaultController<Uint8Array>, done: boolean) => {
    if (!voiced) return;
    for (const text of speechParts(reply, done).slice(said)) {
      const voice = signReply(text);
      if (voice) controller.enqueue(line({ t: EVENT_SAY, text, voice, clip: openerClip(text) }));
      said += 1;
    }
  };

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        // Keep reading until something is sent: a chunk can be empty once the tag is gone, and a pull
        // that sends nothing would never be called again.
        for (;;) {
          const { value, done } = await iterator.next();
          if (done) {
            // A reply that was only a tag is no reply.
            sayNext(controller, true);
            controller.enqueue(line(sentText ? { t: EVENT_DONE } : { t: EVENT_ERROR, code: "empty_response" }));
            controller.close();
            return;
          }
          if (value.kind === "mood") {
            controller.enqueue(line({ t: EVENT_MOOD, mood: value.mood }));
            return;
          }
          // The model sometimes opens with a blank line after the tag.
          const text = sentText ? value.text : value.text.replace(/^\s+/, "");
          if (text) {
            sentText = true;
            reply += text;
            controller.enqueue(line({ t: EVENT_DELTA, text }));
            sayNext(controller, false);
            return;
          }
        }
      } catch (e) {
        if (request.signal.aborted) {
          controller.close();
          return;
        }
        const code = classifyError(e);
        console.error(`[windy-pop] model failed: ${code}`);
        controller.enqueue(line({ t: EVENT_ERROR, code }));
        controller.close();
      }
    },
    async cancel() {
      await iterator.return?.(undefined);
    },
  });

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
      "x-windy-pop-mode": mock ? "mock" : "live",
    },
  });
}
