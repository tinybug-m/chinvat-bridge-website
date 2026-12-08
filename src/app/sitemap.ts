import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/constants";
import { buildSitemap } from "@/lib/blog-helpers";
import { getPublishedArticles, getServerCovers, getSitemapEntries } from "@/lib/content/read";
import { coverFor } from "@/lib/insight-covers";
import { METHOD_UPDATED } from "@/lib/seo-audit/methodology";

/*
 * Entries come from Supabase's sitemap_entries() (published pages that are not noindex, and published
 * articles; never drafts), cached under the `sitemap` tag. Publication events expire it, so no deploy
 * is needed. lastModified appears only where the content carries a real date. If Supabase cannot be
 * reached and no good copy is cached, this fails rather than publish a sitemap without articles.
 *
 * The route itself is dynamic: only the data is cached. As an ISR route handler on Vercel, the
 * rendered sitemap was never purged by revalidateTag("sitemap") or revalidatePath("/sitemap.xml")
 * (pages were), so new articles appeared only after the 24-hour timer, and sometimes not even then.
 *
 * Each article lists its cover image (the same file its page, Open Graph tags and structured data
 * use), so image search finds it from the sitemap as well as the page.
 */
export const dynamic = "force-dynamic";

/** Pages that live in code rather than the content store, so sitemap_entries() can't list them. */
const CODE_PAGES = [
  { kind: "page" as const, path: "/tools/seo-audit", lastModified: null },
  { kind: "page" as const, path: "/tools/seo-audit/methodology", lastModified: METHOD_UPDATED },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [entries, articles, server] = await Promise.all([getSitemapEntries(), getPublishedArticles(), getServerCovers()]);
  const covers = new Map(articles.map((a) => [`/insights/${a.slug}`, coverFor(a, server.get(a.slug)).src]));
  return buildSitemap(
    SITE_URL,
    [...entries, ...CODE_PAGES.filter((p) => !entries.some((e) => e.path === p.path))].map((e) => (e.kind === "article" && covers.has(e.path) ? { ...e, images: [covers.get(e.path) as string] } : e)),
  );
}
