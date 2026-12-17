import { createPrivateKey, createPublicKey, createHash, randomBytes, sign, type KeyObject } from "node:crypto";

/*
 * Proves that a request comes from our audit checker: Web Bot Auth, i.e. HTTP Message Signatures
 * (RFC 9421) with an Ed25519 key. The public key is served, signed too, at DIRECTORY_PATH, which is the
 * address given to Cloudflare. https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/
 *
 * WEB_BOT_AUTH_PRIVATE_KEY holds the private key (PKCS#8 DER, base64). Without it requests simply go
 * unsigned and the directory answers 404. Pure apart from the clock and nonce, so tests run it directly.
 */

export const DIRECTORY_PATH = "/.well-known/http-message-signatures-directory";
export const DIRECTORY_TYPE = "application/http-message-signatures-directory+json";
/** Long enough for clocks that disagree a little, too short to be worth replaying. */
const LIFETIME_SECONDS = 60;

export interface BotKey {
  privateKey: KeyObject;
  /** The public key, as the directory publishes it. */
  jwk: { kty: "OKP"; crv: "Ed25519"; x: string };
  /** RFC 7638 thumbprint of the public key: its name in every signature. */
  keyid: string;
}

export const thumbprint = (x: string) => createHash("sha256").update(`{"crv":"Ed25519","kty":"OKP","x":"${x}"}`).digest("base64url");

export function readBotKey(value: string | undefined): BotKey | null {
  if (!value?.trim()) return null;
  try {
    const privateKey = createPrivateKey({ key: Buffer.from(value.trim(), "base64"), format: "der", type: "pkcs8" });
    const { x, crv } = createPublicKey(privateKey).export({ format: "jwk" });
    if (crv !== "Ed25519" || !x) return null;
    return { privateKey, jwk: { kty: "OKP", crv: "Ed25519", x }, keyid: thumbprint(x) };
  } catch {
    return null;
  }
}

let cached: BotKey | null | undefined;
export function botKey(): BotKey | null {
  if (cached === undefined) {
    cached = readBotKey(process.env.WEB_BOT_AUTH_PRIVATE_KEY);
    if (!cached && process.env.WEB_BOT_AUTH_PRIVATE_KEY) console.error("[seo-audit] WEB_BOT_AUTH_PRIVATE_KEY is not a usable Ed25519 key; requests go unsigned");
  }
  return cached;
}

interface Moment {
  created: number;
  expires: number;
  nonce: string;
}
const now = (): Moment => {
  const created = Math.floor(Date.now() / 1000);
  return { created, expires: created + LIFETIME_SECONDS, nonce: randomBytes(64).toString("base64") };
};

const params = (covered: string, key: BotKey, tag: string, { created, expires, nonce }: Moment) =>
  `${covered};created=${created};keyid="${key.keyid}";alg="ed25519";expires=${expires};nonce="${nonce}";tag="${tag}"`;

const signed = (key: BotKey, lines: string[], input: string) => sign(null, Buffer.from([...lines, `"@signature-params": ${input}`].join("\n")), key.privateKey).toString("base64");

/** The three headers that sign one request to `url`. `agent` is the https origin serving the directory. */
export function signRequest(url: URL, agent: string, key: BotKey, at: Moment = now()): Record<string, string> {
  const signatureAgent = `"${agent}"`;
  const input = params('("@authority" "signature-agent")', key, "web-bot-auth", at);
  return {
    "Signature-Agent": signatureAgent,
    "Signature-Input": `sig1=${input}`,
    Signature: `sig1=:${signed(key, [`"@authority": ${url.host}`, `"signature-agent": ${signatureAgent}`], input)}:`,
  };
}

/** The headers that sign the key directory served at `host`, so nobody else can register a copy of it. */
export function signDirectory(host: string, key: BotKey, at: Moment = now()): Record<string, string> {
  const input = params('("@authority";req)', key, "http-message-signatures-directory", at);
  return { "Signature-Input": `sig1=${input}`, Signature: `sig1=:${signed(key, [`"@authority";req: ${host}`], input)}:` };
}
