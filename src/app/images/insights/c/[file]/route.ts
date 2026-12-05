import { getServerCoverFile } from "@/lib/content/read";
import { SERVER_COVER_FILE } from "@/lib/insight-covers";

/*
 * Covers the SEO automation drew, served from the database on the site's own domain (so search
 * engines index chinvatbridge.com image URLs, and the CSP's img-src 'self' holds). The file name
 * carries the cover's content hash, so a response never changes: the CDN and browsers keep it for a
 * year. Only covers of published articles exist (published_article_cover_file); anything else is 404.
 */

const IMMUTABLE = "public, max-age=31536000, s-maxage=31536000, immutable";

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const m = SERVER_COVER_FILE.exec(file);
  if (!m) return new Response("Not found", { status: 404 });
  const [, , hash, variant = "", ext] = m;
  let found;
  try {
    found = await getServerCoverFile(hash!, variant);
  } catch {
    return new Response("Cover unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
  }
  const expected = ext === "jpg" ? "image/jpeg" : "image/webp";
  if (!found || found.contentType !== expected) return new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
  return new Response(new Uint8Array(found.bytes), {
    headers: { "Content-Type": found.contentType, "Content-Length": String(found.bytes.length), "Cache-Control": IMMUTABLE, "X-Content-Type-Options": "nosniff" },
  });
}
