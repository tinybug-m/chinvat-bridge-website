/*
 * Rate limits for email sign-in links (src/actions/auth.ts). Pure (no imports) so tests run it directly.
 *
 * Three limits, each counted only for requests the one before lets through:
 * - per client address;
 * - per recipient from that address, strict: one client cannot flood an inbox, and filling it locks out
 *   only that client's requests for the recipient, never the recipient's own;
 * - per recipient across all addresses, looser: bounds a flood from many addresses. Filling it is a
 *   lockout of that person's email sign-in, so it takes many addresses and lasts an hour at most.
 * Google sign-in is never limited here. (Security review, 28 Nov 2026: a single address could keep a
 * recipient's one shared window full.)
 */
export interface RateWindow {
  name: string;
  limit: number;
  windowSeconds: number;
}

export const SIGN_IN_ADDRESS_WINDOWS: RateWindow[] = [
  { name: "10m", limit: 10, windowSeconds: 10 * 60 },
  { name: "1d", limit: 30, windowSeconds: 24 * 60 * 60 },
];
export const SIGN_IN_RECIPIENT_WINDOWS: RateWindow[] = [
  { name: "10m", limit: 3, windowSeconds: 10 * 60 },
  { name: "1h", limit: 6, windowSeconds: 60 * 60 },
];
export const SIGN_IN_RECIPIENT_TOTAL_WINDOWS: RateWindow[] = [{ name: "1h", limit: 20, windowSeconds: 60 * 60 }];

export type Limiter = (scope: string, key: string, windows: RateWindow[]) => Promise<boolean>;

/** True when this sign-in-link request must be refused. */
export async function signInLinkLimited(limiter: Limiter, address: string, email: string): Promise<boolean> {
  const recipient = email.trim().toLowerCase();
  if (await limiter("magic-link", address, SIGN_IN_ADDRESS_WINDOWS)) return true;
  if (await limiter("magic-link-recipient-from", `${recipient} ${address}`, SIGN_IN_RECIPIENT_WINDOWS)) return true;
  return limiter("magic-link-recipient", recipient, SIGN_IN_RECIPIENT_TOTAL_WINDOWS);
}
