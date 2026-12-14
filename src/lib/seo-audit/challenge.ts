import type { Blocked } from "./types";

/*
 * Recognises bot protection answering instead of the page: a challenge (a JavaScript check or CAPTCHA a
 * browser passes and a crawler can't) or a block page. Such a response says nothing about the page, so
 * the audit must not read it as content. Services verify real search crawlers by IP address and let them
 * through, so a challenge to our request does not mean Googlebot is challenged; the report says so.
 *
 * Headers services set only when they intervene are trusted at any status. Page-text signatures only count on an
 * error or 202 response, so an article that mentions "Just a moment..." is never mistaken for a challenge.
 * Pure, so tests run it directly.
 */

interface Signature {
  provider: string;
  kind: Blocked["kind"];
  header?: { name: string; value?: RegExp; errorOnly?: boolean };
  body?: RegExp;
}

const SIGNATURES: Signature[] = [
  // Vercel's Security Checkpoint (seen on 403 challenges: x-vercel-mitigated: challenge).
  { provider: "Vercel", kind: "challenge", header: { name: "x-vercel-mitigated", value: /challenge/i } },
  { provider: "Vercel", kind: "refused", header: { name: "x-vercel-mitigated", value: /deny/i } },
  { provider: "Vercel", kind: "challenge", body: /<title>\s*Vercel Security Checkpoint\s*<\/title>/i },
  // Cloudflare marks challenge responses with cf-mitigated: challenge (Cloudflare Challenges docs).
  { provider: "Cloudflare", kind: "challenge", header: { name: "cf-mitigated", value: /challenge/i } },
  { provider: "Cloudflare", kind: "challenge", body: /<title>\s*Just a moment\.\.\.\s*<\/title>|challenges\.cloudflare\.com|_cf_chl_opt/i },
  { provider: "Cloudflare", kind: "refused", body: /Attention Required! \| Cloudflare|Sorry, you have been blocked|cf-error-details/i },
  { provider: "AWS WAF", kind: "challenge", header: { name: "x-amzn-waf-action", value: /challenge|captcha/i } },
  { provider: "AWS WAF", kind: "challenge", body: /AwsWafIntegration|awsWafCookieDomainList/i },
  // DataDome marks every response from a protected site, so its header only counts on an error.
  { provider: "DataDome", kind: "challenge", header: { name: "x-datadome", errorOnly: true } },
  { provider: "DataDome", kind: "challenge", body: /captcha-delivery\.com/i },
  { provider: "Imperva", kind: "challenge", body: /_Incapsula_Resource|Incapsula incident ID/i },
  { provider: "Sucuri", kind: "refused", header: { name: "x-sucuri-block" } },
  { provider: "Sucuri", kind: "refused", body: /Sucuri WebSite Firewall/i },
  { provider: "HUMAN (PerimeterX)", kind: "challenge", body: /px-captcha|_pxAppId/i },
  { provider: "Akamai", kind: "refused", body: /<title>\s*Access Denied\s*<\/title>[\s\S]*Reference\s*(?:#|&#32;&#35;)/i },
];

/** Who served a plain 403 or 429, from the Server header, when it names a protection service. */
function providerFromServer(headers: Record<string, string>): string | null {
  const server = (headers.server ?? "").toLowerCase();
  if (server.includes("cloudflare")) return "Cloudflare";
  if (server.includes("akamai")) return "Akamai";
  if (server === "vercel") return "Vercel";
  if (server.includes("sucuri")) return "Sucuri";
  return null;
}

/** The bot protection or refusal that answered, or null when the response looks like the real page. */
export function detectBlock(status: number, headers: Record<string, string>, body: string): Blocked | null {
  const text = body.slice(0, 65_536);
  const bodyCounts = status >= 400 || status === 202;
  for (const s of SIGNATURES) {
    if (s.header) {
      const value = headers[s.header.name];
      if (value !== undefined && (!s.header.value || s.header.value.test(value)) && (!s.header.errorOnly || status >= 400)) {
        return { kind: s.kind, provider: s.provider, status, evidence: [`${s.header.name}: ${value}`] };
      }
    } else if (s.body && bodyCounts) {
      const match = s.body.exec(text);
      if (match) return { kind: s.kind, provider: s.provider, status, evidence: [`Page text: “${match[0].replace(/<[^>]+>/g, "").trim().slice(0, 80)}”`] };
    }
  }
  if (status === 429) return { kind: "rate-limited", provider: providerFromServer(headers), status, evidence: [`HTTP 429${headers["retry-after"] ? `, Retry-After: ${headers["retry-after"]}` : ""}`] };
  // A 503 that names a time to come back is the server saying "busy, try again", not a broken page.
  if (status === 503 && headers["retry-after"]) return { kind: "unavailable", provider: providerFromServer(headers), status, evidence: [`HTTP 503, Retry-After: ${headers["retry-after"]}`] };
  if (status === 403) return { kind: "refused", provider: providerFromServer(headers), status, evidence: [`HTTP 403${headers.server ? `, Server: ${headers.server}` : ""}`] };
  return null;
}

/*
 * Requests only a bot challenge makes. Cloudflare's /cdn-cgi/challenge-platform/scripts/jsd/ is its
 * passive bot detection, loaded on ordinary pages too, so it doesn't count; Turnstile
 * (challenges.cloudflare.com) is often a contact form's CAPTCHA, so neither does that.
 */
const CHALLENGE_REQUEST = [/\/cdn-cgi\/challenge-platform\/(?!scripts\/jsd\/)/, /captcha-delivery\.com/, /\/_sec\/cp_challenge\//, /\/\.well-known\/vercel\/security\//, /\/px-captcha|captcha\.px-cdn\.net/];

/**
 * Whether Lighthouse met a bot challenge or refusal instead of the page: the page answered with an
 * error status, or the run loaded a challenge's own scripts. Its lab scores would then describe the
 * challenge, not the page.
 */
export function lighthouseMetChallenge(audits: Record<string, { score?: number | null; details?: { items?: { url?: string }[] } }>): boolean {
  if (audits["http-status-code"]?.score === 0) return true;
  const requests = audits["network-requests"]?.details?.items ?? [];
  return requests.some((r) => typeof r.url === "string" && CHALLENGE_REQUEST.some((pattern) => pattern.test(r.url as string)));
}
