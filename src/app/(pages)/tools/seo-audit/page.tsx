import type { Metadata } from "next";
import { SeoAuditTool } from "@/components/seo-audit/SeoAuditTool";
import { Fold } from "@/components/seo-audit/Fold";
import { JsonLdScripts, breadcrumbJsonLd } from "@/components/services/structured-data";
import { Container } from "@/components/system/Container";
import { PageHeader } from "@/components/system/PageHeader";
import { SiteShell } from "@/components/templates/SiteShell";
import { getPublishedPosts } from "@/lib/blog";
import { SITE_NAME, SITE_URL } from "@/lib/constants";
import { getSiteChrome } from "@/lib/content/read";
import { pageMetadata } from "@/lib/metadata";
import { PAGES_PER_DAY, RECHECKS_PER_DAY, SAVED_HOURS } from "@/lib/seo-audit/limits";
import { SHARE_IMAGE } from "@/lib/seo-audit/share";

/*
 * The free SEO audit tool. The page is static; the audit runs through app/api/seo-audit (engine in
 * src/lib/seo-audit). Deliberately minimal: the tool, then what it checks and the questions as
 * folded rows (still in the HTML, so still indexable). Every check is documented in full on
 * ./methodology; keep the two in step.
 */

const PATH = "/tools/seo-audit";
const TITLE = "Free SEO audit tool and website SEO checker";
const DESCRIPTION =
  "Audit a page free, no sign-up: indexing, content, speed, structured data, and whether Google and AI assistants like ChatGPT can reach it. All explained.";

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getSiteChrome();
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: PATH, image: SHARE_IMAGE }, settings);
}

const CHECKS = [
  {
    title: "Crawling and indexing",
    body: "Status codes, redirect chains, robots.txt rules for Googlebot and Bing, noindex in tags and headers, canonical URLs (tracking parameters aside) and whether they resolve, the same page served at other addresses, hreflang, soft 404s, scripts and stylesheets Google can't fetch, and your XML sitemap with a sample of its URLs tested.",
  },
  {
    title: "Search engines and AI assistants",
    body: "What robots.txt lets the crawlers of Google, Bing, ChatGPT, Claude, Perplexity and Apple do, kept apart by search, user requests and model training, plus nosnippet, max-snippet and data-nosnippet.",
  },
  {
    title: "On-page content",
    body: "A real title and meta description and how they show in results, the main heading and outline, leftover placeholder text, the page language, and duplicate titles and descriptions across the pages it links to.",
  },
  {
    title: "Technical",
    body: "HTTPS and the http-to-https redirect, one version of the domain, server response time, compression, the mobile viewport, mixed content, JavaScript-only rendering, HTTPS certificate expiry, whether visits are measured at all, and Lighthouse's own SEO checks.",
  },
  {
    title: "Speed and Core Web Vitals",
    body: "Google PageSpeed Insights on a simulated phone, plus real-visitor Core Web Vitals from the Chrome UX Report when Google has enough data.",
  },
  {
    title: "Links",
    body: "Internal and external links, links with no text or vague text, nofollow on your own links, and a sample tested: only missing pages count as broken, internal links that go through a redirect are flagged, and so is a phone number visitors can't tap to call.",
  },
  {
    title: "Images, structured data and sharing",
    body: "Alt text that describes the image, missing and oversized images, dimensions, lazy loading, valid JSON-LD and whether each type has what Google requires for its rich result, local business markup, and Open Graph and X cards with a share image that loads.",
  },
];

const FAQ = [
  {
    question: "What makes it different?",
    answer:
      "It reads the HTML your server sends, which is what every crawler gets first. It tells AI search crawlers apart from AI training crawlers. It says plainly when it couldn't check something instead of scoring it as a failure. And only confirmed problems and real recommendations move the score.",
  },
  {
    question: "How is the score worked out?",
    answer:
      "Each scored check passes (full credit), is worth improving (half) or is a confirmed problem (none), weighted by how much it matters. Categories are weighted by their effect on search, crawling and indexing most. Notes, checks we couldn't complete, social tags and AI crawler access are reported but not scored. Passing the bare minimum (the page loads, can be indexed, uses HTTPS) earns nothing on its own. A page we can confirm Google is kept from reading or indexing (noindex, a robots.txt block, an error status) scores 40 at most; one that isn’t set up for phones, is slow, or has several confirmed problems is held well below. “Good” (90 or more) needs no confirmed problem and only a few things to improve; “Excellent” (95 or more), almost none. The report says when a cap applies, why, and what caused it. When something might keep the page out of Google but we can’t confirm it, the report says so instead of calling the page “Good”. The methodology page lists every weight.",
  },
  {
    question: "Can ChatGPT, Claude and Perplexity reach my site?",
    answer:
      "The audit shows what your robots.txt allows each of their crawlers to do with the page, and what Google's snippet rules allow in AI Overviews. It can't prove a crawler gets through: firewalls recognise crawlers by IP address, which only the crawler itself has. Pretending to be one would prove nothing.",
  },
  {
    question: "Why did it say it couldn't read my page?",
    answer:
      "Your bot protection (Cloudflare, Vercel and others) answered our request with a challenge or refusal, or hung up without answering. That usually doesn't affect Google, which these services recognise and let through, so the audit reports what it could check around the page (robots.txt, the sitemap, HTTPS, AI assistants' access and Google's speed data) and gives only a partial score rather than a misleading one. Search Console's URL Inspection shows what Googlebot gets.",
  },
  {
    question: "Does it crawl my whole site?",
    answer:
      "No. It audits the page you enter in depth, together with the site-wide signals that affect it: robots.txt, the sitemap and a sample of its URLs, the http and www versions of the domain, what a missing page answers, and up to 8 of the pages it links to, read to catch shared titles and descriptions. Problems that need every page, such as orphan pages, need a full crawl.",
  },
  {
    question: `Why only ${PAGES_PER_DAY} pages per website?`,
    answer:
      `So nobody can use this tool to bother or test somebody else's website. Each website gets ${PAGES_PER_DAY} different pages in ${SAVED_HOURS} hours, counted across everyone who uses the tool. A page that was already checked shows its saved report instead of visiting the site again, and “Check again” makes a new one, up to ${RECHECKS_PER_DAY} times a day per website. Anything after a “?” in an address is left out, and our checker never sends it.`,
  },
  {
    question: "Does it see content loaded by JavaScript?",
    answer:
      "It reads the HTML as your server sends it, which is what every crawler sees first. If most of the page only appears after JavaScript runs, the audit says so, because many crawlers and AI assistants never run it.",
  },
  {
    question: "Why is performance sometimes missing?",
    answer:
      "Speed comes from Google PageSpeed Insights, which loads the page on a simulated phone. When Google is busy or the page takes too long, the rest of the report still stands and the score is worked out from the other categories.",
  },
  {
    question: "Do you keep the sites I audit?",
    answer:
      `We keep a short record of each audit: the address checked, its score and when, so we can see how the tool is used, but not your IP address. The full report is kept so it can be shown again for ${SAVED_HOURS} hours to anyone who checks the same page, including from a shared link. It is deleted once it is older than that and another audit is saved. Your browser also keeps a copy for half an hour, so refreshing the page is instant.`,
  },
];

// Articles come from the editorial backend; refresh hourly like /insights.
export const revalidate = 3600;

export default async function SeoAuditPage() {
  const url = `${SITE_URL}${PATH}`;
  // Further reading: the SEO articles, so readers of the tool find them (and search engines follow the links).
  const reading = (await getPublishedPosts().catch(() => [])).filter((post) => post.meta.category === "SEO & Discovery").slice(0, 8);
  return (
    <SiteShell>
      <PageHeader kicker="Free tool" title="Free SEO audit" lede="What’s stopping your site ranking, in about a minute. No sign-up." compact />

      <section aria-label="Run an audit" className="pt-10 pb-section lg:pt-12">
        <Container>
          <SeoAuditTool />
        </Container>
      </section>

      {/* Kept in the page for search engines and the curious, folded away for everyone else. */}
      <section aria-label="About the audit" className="pb-section print:hidden">
        <Container>
          <div className="border-b border-line">
            <Fold title="What it checks">
              <dl className="grid max-w-measure gap-5">
                {CHECKS.map((c) => (
                  <div key={c.title}>
                    <dt className="text-small font-medium text-ink">{c.title}</dt>
                    <dd className="mt-1 text-small text-pretty text-ink-soft">{c.body}</dd>
                  </div>
                ))}
              </dl>
            </Fold>
            {FAQ.map((item) => (
              <Fold key={item.question} title={item.question}>
                <p className="max-w-measure text-body text-pretty text-ink-soft">{item.answer}</p>
              </Fold>
            ))}
          </div>
          <p className="mt-6 text-small">
            <a href={`${PATH}/methodology`} className="text-ink-soft underline decoration-line-strong underline-offset-2 hover:text-cobalt-700">
              Full methodology
            </a>
          </p>
          {reading.length > 0 ? (
            <div className="mt-12 max-w-measure">
              <h2 className="font-display text-subheading font-medium text-ink">Further reading</h2>
              <ul className="mt-4 space-y-2">
                {reading.map((post) => (
                  <li key={post.meta.slug}>
                    <a href={`/insights/${post.meta.slug}`} className="text-body text-ink-soft underline decoration-line-strong underline-offset-2 hover:text-cobalt-700">
                      {post.meta.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Container>
      </section>

      <JsonLdScripts
        data={[
          {
            "@context": "https://schema.org",
            "@type": "WebApplication",
            "@id": `${url}#app`,
            name: `${SITE_NAME} SEO audit`,
            url,
            description: DESCRIPTION,
            applicationCategory: "BusinessApplication",
            applicationSubCategory: "SEO audit",
            // Google's Software app rich result also needs aggregateRating or review; there are none to show, so none are claimed.
            featureList: CHECKS.map((c) => c.title),
            operatingSystem: "Any",
            browserRequirements: "Requires JavaScript.",
            isAccessibleForFree: true,
            offers: { "@type": "Offer", price: "0", priceCurrency: "GBP" },
            provider: { "@id": `${SITE_URL}/#organization` },
          },
          breadcrumbJsonLd([{ name: "SEO audit", path: PATH }]),
        ]}
      />
    </SiteShell>
  );
}
