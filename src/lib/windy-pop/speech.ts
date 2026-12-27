// Windy Pup's voice: our own small voice service (docs/WINDY_PUP.md, "The voice"). It may be slow, busy or gone, and the
// chat must not notice: every request has a time limit, and after a few failures the voice rests for a minute.
// The key and the service's own error text never leave this module.
import { createHmac, timingSafeEqual } from "node:crypto";
import { WindyError, classifyError } from "./errors";

/** The longest piece takes about 4 s to make, and may wait for the one before it. */
const TIMEOUT_MS = 12_000;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
/** This many failures in a row turn the voice off for REST_MS; then one request tries again. */
export const FAILURES = 3;
export const REST_MS = 60_000;

type Env = Record<string, string | undefined>;
const read = (env: Env, name: string) => env[name]?.trim() || undefined;
const settings = (env: Env) => {
  const url = read(env, "VOICE_BASE_URL");
  const key = read(env, "VOICE_API_KEY");
  return url && key ? { url: url.replace(/\/+$/, ""), key } : undefined;
};

/** Per server instance: enough to stop a dead voice service from being asked again and again. */
const breaker = { failures: 0, restUntil: 0 };
export const resetVoice = () => void Object.assign(breaker, { failures: 0, restUntil: 0 });
const resting = (now: number) => now < breaker.restUntil;

/** Set up here, and not resting after failures. */
export const hasVoice = (env: Env = process.env, now = Date.now()) => Boolean(settings(env)) && !resting(now);

/** Signs a reply, so the voice only ever reads what Windy Pup really said, never a visitor's own text. */
export function signReply(text: string, env: Env = process.env): string | undefined {
  const key = settings(env)?.key;
  return key && createHmac("sha256", key).update(`windy-voice:v1:${text}`).digest("base64url");
}

export function isSignedReply(text: string, signature: string, env: Env = process.env): boolean {
  const expected = signReply(text, env);
  if (!expected) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

let warmedAt = 0;
/** Opens the connection to the voice service ahead of the first words. Says nothing about failures: synthesize() counts those. */
export async function warmVoice(env: Env = process.env): Promise<void> {
  const service = settings(env);
  const now = Date.now();
  if (!service || resting(now) || now - warmedAt < 3000) return;
  warmedAt = now;
  await fetch(`${service.url}/health`, { signal: AbortSignal.timeout(2000), redirect: "error" })
    .then((res) => res.arrayBuffer())
    .catch(() => {});
}

/** One piece of speech, as an audio file. */
export async function synthesize(input: string, signal?: AbortSignal, env: Env = process.env, timeoutMs = TIMEOUT_MS): Promise<{ audio: ArrayBuffer; type: string }> {
  const service = settings(env);
  if (!service || resting(Date.now())) throw new WindyError("not_configured");
  // After a rest, one failure is enough to rest again.
  if (breaker.restUntil) Object.assign(breaker, { failures: FAILURES - 1, restUntil: 0 });
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const res = await fetch(`${service.url}/audio/speech`, {
      method: "POST",
      headers: { Authorization: `Bearer ${service.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ voice: read(env, "VOICE_NAME"), input, response_format: "mp3" }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      redirect: "error",
    });
    const type = res.headers.get("content-type") ?? "";
    // 503 is the service saying it is busy with others: it works, so it does not count as a failure.
    if (res.status === 503) throw new WindyError("rate_limited");
    if (!res.ok || !type.startsWith("audio/")) throw new WindyError("upstream_error");
    const audio = await res.arrayBuffer();
    if (!audio.byteLength || audio.byteLength > MAX_AUDIO_BYTES) throw new WindyError("upstream_error");
    breaker.failures = 0;
    return { audio, type };
  } catch (e) {
    // The visitor left: nobody's fault.
    if (signal?.aborted) throw e;
    const code = classifyError(e, timeout.aborted);
    if (code !== "rate_limited" && ++breaker.failures >= FAILURES) {
      breaker.restUntil = Date.now() + REST_MS;
      console.error(`[windy-voice] resting for ${REST_MS / 1000}s after ${breaker.failures} failures (${code})`);
    }
    throw new WindyError(code);
  }
}
