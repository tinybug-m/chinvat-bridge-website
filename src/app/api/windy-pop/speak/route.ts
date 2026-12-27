import "server-only";
import { z } from "zod";
import { clientAddress } from "@/lib/client-address";
import { isRateLimited } from "@/lib/rate-limit";
import { readBodyLimited } from "@/lib/read-body";
import { voiceBudget } from "@/lib/windy-pop/budget";
import { classifyError } from "@/lib/windy-pop/errors";
import { isLabEnabled } from "@/lib/windy-pop/limits";
import { hasVoice, isSignedReply, synthesize, warmVoice } from "@/lib/windy-pop/speech";
import { PART_CHARS } from "@/lib/windy-pop/speech-text";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bodySchema = z.object({ text: z.string().min(1).max(PART_CHARS), voice: z.string().min(1).max(100) });

const err = (code: string, status: number, headers?: Record<string, string>) => Response.json({ error: { code } }, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Called when a question is sent: this function and its connection to the voice are then ready when the first words are. */
export async function GET() {
  if (!isLabEnabled() || !hasVoice()) return new Response(null, { status: 404 });
  await warmVoice();
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

/** One piece of a reply, spoken. */
export async function POST(request: Request) {
  if (!isLabEnabled() || !hasVoice()) return new Response(null, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return err("unsupported_media_type", 415);
  const raw = await readBodyLimited(request, 4 * 1024);
  if (raw === null) return err("payload_too_large", 413);
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err("invalid_request", 400);
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return err("invalid_request", 400);
  const { text, voice } = parsed.data;
  if (!isSignedReply(text, voice)) return err("invalid_request", 403);

  const address = clientAddress((n) => request.headers.get(n), process.env);
  // The sound is made while the limits are checked; over the limit, it is thrown away.
  const over = new AbortController();
  const speech = synthesize(text, AbortSignal.any([request.signal, over.signal]));
  speech.catch(() => {});
  const budget = await voiceBudget(isRateLimited, address, { WINDY_VOICE_DAILY_LIMIT: process.env.WINDY_VOICE_DAILY_LIMIT });
  if (!budget.ok) {
    over.abort();
    if (budget.scope === "global") console.error("[windy-voice] daily budget reached");
    return err("rate_limited", 429, { "Retry-After": String(budget.retryAfter) });
  }
  try {
    const { audio, type } = await speech;
    return new Response(audio, { headers: { "Content-Type": type, "Cache-Control": "no-store" } });
  } catch (e) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    const code = classifyError(e);
    console.error(`[windy-voice] voice failed: ${code}`);
    return err(code, code === "rate_limited" ? 429 : 502);
  }
}
