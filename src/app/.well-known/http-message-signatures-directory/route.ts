import { SITE_URL } from "@/lib/constants";
import { botKey, DIRECTORY_TYPE, signDirectory } from "@/lib/seo-audit/web-bot-auth";

/*
 * The public key of the SEO audit's checker, for Cloudflare and anyone else verifying its signed
 * requests (lib/seo-audit/web-bot-auth.ts). Signed afresh for each answer, so it is never cached.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  const key = botKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(JSON.stringify({ keys: [key.jwk] }), {
    headers: { "Content-Type": DIRECTORY_TYPE, "Cache-Control": "no-store", ...signDirectory(new URL(SITE_URL).host, key) },
  });
}
