/*
 * Windy Pup's shared limits and daily budget. Pure (the limiter is passed in) so tests run it directly;
 * the route passes isRateLimited (src/lib/rate-limit.ts), which counts in Supabase across every Vercel
 * instance. The in-memory burst check in limits.ts runs first and only saves database calls in a flood.
 *
 * Per client address (an IPv6 /64, edge-set headers only: src/lib/client-address.ts): 10 a minute,
 * 60 an hour, 200 a day. For everyone together: WINDY_POP_DAILY_LIMIT replies a day (default 1500),
 * a ceiling on model spend whatever the number of addresses. When it is reached the chat answers
 * "rate_limited" until the window ends and the page still offers the contact form.
 * Set a spend cap at the model provider as well: this budget counts requests, not tokens.
 */
export interface RateWindow {
  name: string;
  limit: number;
  windowSeconds: number;
}
export type Limiter = (scope: string, key: string, windows: RateWindow[]) => Promise<boolean>;

export const CHAT_ADDRESS_WINDOWS: RateWindow[] = [
  { name: "1m", limit: 10, windowSeconds: 60 },
  { name: "1h", limit: 60, windowSeconds: 60 * 60 },
  { name: "1d", limit: 200, windowSeconds: 24 * 60 * 60 },
];
export const DEFAULT_DAILY_LIMIT = 1500;

export function dailyLimit(env: { WINDY_POP_DAILY_LIMIT?: string }): number {
  const parsed = Number.parseInt(env.WINDY_POP_DAILY_LIMIT ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 1_000_000) : DEFAULT_DAILY_LIMIT;
}

export type BudgetResult = { ok: true } | { ok: false; scope: "address" | "global"; retryAfter: number };

/** Counts one chat request. The global budget is spent only by requests the address limit lets through. */
export async function chatBudget(limiter: Limiter, address: string, env: { WINDY_POP_DAILY_LIMIT?: string }): Promise<BudgetResult> {
  if (await limiter("windy-pop-chat", address, CHAT_ADDRESS_WINDOWS)) return { ok: false, scope: "address", retryAfter: 60 };
  const global = [{ name: "1d", limit: dailyLimit(env), windowSeconds: 24 * 60 * 60 }];
  if (await limiter("windy-pop-chat-global", "all", global)) return { ok: false, scope: "global", retryAfter: 3600 };
  return { ok: true };
}

/* The voice (speech.ts) runs on one small server, so it has its own limits. One reply is about four to six pieces. */
export const VOICE_ADDRESS_WINDOWS: RateWindow[] = [
  { name: "1m", limit: 45, windowSeconds: 60 },
  { name: "1d", limit: 400, windowSeconds: 24 * 60 * 60 },
];
export const DEFAULT_VOICE_DAILY_LIMIT = 3000;

/** Counts one spoken piece. Past the limit the reply is still on the screen, only silent. */
export async function voiceBudget(limiter: Limiter, address: string, env: { WINDY_VOICE_DAILY_LIMIT?: string }): Promise<BudgetResult> {
  if (await limiter("windy-pop-voice", address, VOICE_ADDRESS_WINDOWS)) return { ok: false, scope: "address", retryAfter: 60 };
  const parsed = Number.parseInt(env.WINDY_VOICE_DAILY_LIMIT ?? "", 10);
  const limit = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 1_000_000) : DEFAULT_VOICE_DAILY_LIMIT;
  if (await limiter("windy-pop-voice-global", "all", [{ name: "1d", limit, windowSeconds: 24 * 60 * 60 }])) return { ok: false, scope: "global", retryAfter: 3600 };
  return { ok: true };
}
