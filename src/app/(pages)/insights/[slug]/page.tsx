import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";
import { ArticleBody } from "@/components/insights/ArticleBody";
import { ArticleEnd } from "@/components/insights/ArticleEnd";
import { InsightCover } from "@/components/insights/InsightCover";
import { ArrowIcon } from "@/components/system/ArrowIcon";
import { Container } from "@/components/system/Container";
import { PageHeader } from "@/components/system/PageHeader";
import { Prose } from "@/components/system/Prose";
import { TextLink } from "@/components/system/TextLink";
import { SiteShell } from "@/components/templates/SiteShell";
import { formatPostDate, getArticle, getPublishedPosts, getPublishedSlugs } from "@/lib/blog";
import { ARTICLE_AUTHOR, ARTICLE_AUTHOR_URL, SITE_URL, SITE_NAME } from "@/lib/constants";
import { SHARED_OPEN_GRAPH, documentTitle } from "@/lib/metadata";
import { COVER_OG_SIZE, COVER_SIZE } from "@/lib/insight-covers";

interface PageProps {
  params: Promise<{ slug: string }>;
}

/*
 * Articles come from Supabase (article reads in lib/content/read.ts). Published ones are prerendered
 * at build; one published later renders on its first request (dynamicParams) and is cached like the
 * rest. A publication event expires the cache (see app/api/editorial/revalidate); the daily revalidate
 * is a safety net. A slug that is not published is a 404; a former slug redirects permanently
 * (article_redirect). Related reading and link targets use the cached article list, not a new query.
 */
export const dynamicParams = true;
export const revalidate = 3600;

export async function generateStaticParams() {
  return (await getPublishedPosts()).map((post) => ({ slug: post.meta.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const found = await getArticle(slug);
  if (found.kind !== "article") return {};
  const post = found.article;

  const url = `${SITE_URL}/insights/${post.meta.slug}`;
  const title = post.meta.seoTitle ?? post.meta.title;
  const cover = post.meta.cover;

  return {
    title: documentTitle(title),
    description: post.meta.description,
    alternates: { canonical: `/insights/${post.meta.slug}` },
    openGraph: {
      ...SHARED_OPEN_GRAPH,
      title,
      description: post.meta.description,
      url,
      type: "article",
      publishedTime: post.meta.date,
      modifiedTime: post.meta.updated ?? post.meta.date,
      images: [{ url: cover.og, width: COVER_OG_SIZE.width, height: COVER_OG_SIZE.height, alt: cover.alt, type: "image/jpeg" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: post.meta.description,
      images: [{ url: cover.og, alt: cover.alt }],
    },
  };
}

export default async function InsightArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const found = await getArticle(slug);

  if (found.kind === "redirect") permanentRedirect(`/insights/${found.slug}`);
  if (found.kind === "missing") notFound();

  const post = found.article;
  const related = post.related;
  const published = await getPublishedSlugs();

  const url = `${SITE_URL}/insights/${post.meta.slug}`;
  // The same node the root layout declares, so search engines tie each article to the business.
  const organization = { "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: SITE_NAME, url: SITE_URL };
  // Articles the backend signs as the company carry the writer's byline; a named author from the backend wins.
  const named = Boolean(post.meta.author) && post.meta.author !== SITE_NAME;
  const author = named ? post.meta.author : ARTICLE_AUTHOR;
  const authorUrl = named ? undefined : ARTICLE_AUTHOR_URL;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${url}#article`,
    headline: post.meta.title,
    description: post.meta.description,
    url,
    inLanguage: "en-GB",
    // 16:9, 4:3 and 1:1, each at least 1200 pixels wide, as Google's Article guidance asks.
    image: post.meta.cover.structured.map((src, i) => ({
      "@type": "ImageObject",
      url: `${SITE_URL}${src}`,
      width: i === 0 ? COVER_SIZE.width : i === 1 ? 1600 : 1200,
      height: i === 0 ? COVER_SIZE.height : 1200,
      ...(i === 0 ? { caption: post.meta.cover.alt } : {}),
    })),
    datePublished: post.meta.date,
    dateModified: post.meta.updated ?? post.meta.date,
    author: { "@type": "Person", name: author, ...(authorUrl ? { url: authorUrl, sameAs: [authorUrl] } : {}), worksFor: { "@id": `${SITE_URL}/#organization` } },
    publisher: organization,
    isPartOf: { "@id": `${SITE_URL}/#website` },
    mainEntityOfPage: url,
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Insights", item: `${SITE_URL}/insights` },
      { "@type": "ListItem", position: 3, name: post.meta.title, item: url },
    ],
  };

  return (
    <SiteShell>
      <article aria-labelledby="article-title">
        <PageHeader
          kicker={post.meta.category}
          title={post.meta.title}
          titleId="article-title"
          lede={post.meta.description}
          ruled={false}
        />

        <Container>
          <figure className="overflow-hidden border border-line bg-paper-raised">
            <InsightCover cover={post.meta.cover} priority sizes="(min-width: 1440px) 1280px, calc(100vw - 2.5rem)" />
          </figure>
        </Container>

        <Container className="grid grid-cols-1 gap-y-10 pt-10 pb-section lg:grid-cols-12 lg:gap-x-6 lg:pt-16">
          <aside aria-label="About this article" className="lg:col-span-3">
            <div className="lg:sticky lg:top-28">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-small lg:grid-cols-1">
                <div>
                  <dt className="text-ink-muted">Written by</dt>
                  <dd className="mt-1 text-ink">
                    {authorUrl ? (
                      <TextLink href={authorUrl} rel="author noopener" target="_blank">
                        {author}
                        <span className="sr-only"> on LinkedIn (opens in a new tab)</span>
                      </TextLink>
                    ) : (
                      author
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Published</dt>
                  <dd className="mt-1 text-ink">
                    <time dateTime={post.meta.date}>{formatPostDate(post.meta.date)}</time>
                  </dd>
                </div>
                {post.meta.updated ? (
                  <div>
                    <dt className="text-ink-muted">Updated</dt>
                    <dd className="mt-1 text-ink">
                      <time dateTime={post.meta.updated}>{formatPostDate(post.meta.updated)}</time>
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-ink-muted">Reading time</dt>
                  <dd className="mt-1 text-ink">{post.meta.readingMinutes} min read</dd>
                </div>
              </dl>
              {post.meta.category === "SEO & Discovery" ? (
                <div className="mt-6 rounded-[2px] border border-line bg-paper-raised p-4 lg:mt-8">
                  <p className="text-small font-medium text-ink">Check your own site</p>
                  <p className="mt-1 text-small text-ink-soft">Our free SEO audit checks a page and shows what&rsquo;s holding it back.</p>
                  <TextLink href="/tools/seo-audit" className="mt-3 inline-flex min-h-11 items-center gap-2 text-small font-medium">
                    Run a free audit
                    <ArrowIcon className="group-hover/link:translate-x-0.5" />
                  </TextLink>
                </div>
              ) : null}
              <TextLink
                href="/insights"
                className="mt-6 inline-flex min-h-11 items-center gap-2 text-small lg:mt-8"
              >
                <ArrowIcon className="rotate-180 group-hover/link:-translate-x-0.5" />
                All insights
              </TextLink>
            </div>
          </aside>

          <Prose className="lg:col-span-7 lg:col-start-4">
            <ArticleBody content={post.content} published={published} />
          </Prose>
        </Container>

        {post.meta.category === "SEO & Discovery" ? (
          <ArticleEnd
            related={related}
            title="See where your own site stands."
            lede={
              <>
                Run a page through our{" "}
                <Link href="/tools/seo-audit" className="text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700">
                  free SEO audit tool
                </Link>
                , or tell us what you&rsquo;re working on.
              </>
            }
          />
        ) : (
          <ArticleEnd related={related} />
        )}
      </article>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }} />
    </SiteShell>
  );
}
