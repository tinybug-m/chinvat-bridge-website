import type { Metadata } from "next";
import { SeoDiagram } from "@/components/home/services/diagrams";
import { PlateDiagram } from "@/components/home/services/PlateDiagram";
import { ArticleEnd } from "@/components/insights/ArticleEnd";
import { SeoAuditTool } from "@/components/seo-audit/SeoAuditTool";
import { FaqList, LinkList, ServiceSection, TextGrid } from "@/components/services/ServiceBlocks";
import { JsonLdScripts, breadcrumbJsonLd } from "@/components/services/structured-data";
import { Container } from "@/components/system/Container";
import { PageHeader } from "@/components/system/PageHeader";
import { SiteShell } from "@/components/templates/SiteShell";
import { SITE_NAME, SITE_URL } from "@/lib/constants";
import { getSiteChrome } from "@/lib/content/read";
import { pageMetadata } from "@/lib/metadata";
import { SHARE_IMAGE } from "@/lib/seo-audit/share";

/*
 * The free SEO audit tool. The page is static; the audit runs through app/api/seo-audit (engine in
 * src/lib/seo-audit). The copy below the tool is the page's indexable content: what the audit
 * checks, what sets it apart, how it scores and its limits, so the page is useful before anyone runs
 * it. Every check is documented in full on ./methodology; keep the two in step.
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
    body: "Status codes, redirect chains, robots.txt rules for Googlebot and Bing, noindex in tags and headers, canonical URLs (tracking parameters aside), hreflang, soft 404s and your XML sitemap.",
  },
  {
    title: "Search engines and AI assistants",
    body: "What robots.txt lets the crawlers of Google, Bing, ChatGPT, Claude, Perplexity and Apple do, kept apart by search, user requests and model training, plus nosnippet, max-snippet and data-nosnippet.",
  },
  {
    title: "On-page content",
    body: "A real title and meta description and how they show in results, the main heading and outline, the text in the HTML, and the page language.",
  },
  {
    title: "Technical",
    body: "HTTPS and the http-to-https redirect, one version of the domain, server response time, compression, the mobile viewport, mixed content and JavaScript-only rendering.",
  },
  {
    title: "Speed and Core Web Vitals",
    body: "Google PageSpeed Insights on a simulated phone, plus real-visitor Core Web Vitals from the Chrome UX Report when Google has enough data.",
  },
  {
    title: "Links",
    body: "Internal and external links, links with no text or vague text, nofollow on your own links, and a sample tested: only missing pages count as broken.",
  },
  {
    title: "Images, structured data and sharing",
    body: "Alt text and dimensions, lazy loading, valid JSON-LD and whether each type has what Google requires for its rich result, and Open Graph and X cards.",
  },
];

const DIFFERENT = [
  {
    title: "It reads what crawlers read",
    body: "The HTML your server sends, before any JavaScript runs. That is what every crawler gets first, and all that many AI assistants ever see.",
  },
  {
    title: "It tells AI search from AI training",
    body: "Blocking a model-training crawler doesn't remove you from ChatGPT or Perplexity search; blocking their search crawlers does. The report keeps the two apart, provider by provider.",
  },
  {
    title: "It says when it couldn't check",
    body: "If bot protection answers instead of your page, or a link refuses automated checks, you are told so. It is never scored as a failure, and there is no score made up from a challenge page.",
  },
  {
    title: "Problems, recommendations and notes are kept apart",
    body: "Only confirmed problems and real recommendations move the score. Preferences such as title length or word count are notes, because Google doesn't rank by them.",
  },
];

const FAQ = [
  {
    question: "How is the score worked out?",
    answer:
      "Each scored check passes (full credit), is worth improving (half) or is a confirmed problem (none), weighted by how much it matters. Categories are weighted by their effect on search, crawling and indexing most. Notes, checks we couldn't complete, social tags and AI crawler access are reported but not scored. A page that can't be indexed at all (blocked, noindex or an error) scores 40 at most. The methodology page lists every weight.",
  },
  {
    question: "Can ChatGPT, Claude and Perplexity reach my site?",
    answer:
      "The audit shows what your robots.txt allows each of their crawlers to do with the page, and what Google's snippet rules allow in AI Overviews. It can't prove a crawler gets through: firewalls recognise crawlers by IP address, which only the crawler itself has. Pretending to be one would prove nothing.",
  },
  {
    question: "Why did it say it couldn't read my page?",
    answer:
      "Your bot protection (Cloudflare, Vercel and others) answered our request with a challenge or refusal. That usually doesn't affect Google, which these services recognise and let through, so the audit gives no score rather than a misleading one. Search Console's URL Inspection shows what Googlebot gets.",
  },
  {
    question: "Does it crawl my whole site?",
    answer:
      "No. It audits the page you enter in depth, together with the site-wide signals that affect it: robots.txt, the sitemap, the http and www versions of the domain. Problems that only show across many pages, such as duplicate titles or orphan pages, need a full crawl.",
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
      "We keep a short record of each audit: the address checked, its score and when, so we can see how the tool is used. Not the full report, and not your IP address. Your browser keeps the report for half an hour, so refreshing the page shows it again instantly; “Run a fresh audit” checks the site anew after you change something. A shared link opened elsewhere runs the audit again. To protect the sites being checked, each visitor and each site can be audited a limited number of times per hour.",
  },
];

export default function SeoAuditPage() {
  const url = `${SITE_URL}${PATH}`;
  return (
    <SiteShell>
      <PageHeader
        kicker="Free tool"
        title="Free SEO audit tool"
        lede="A website SEO checker that reads a page the way crawlers do: what stops it ranking, and whether search engines and AI assistants can reach it. Scored and explained in plain English, with every check documented."
        compact
        aside={
          <PlateDiagram viewBox="16 40 384 240" loop className="w-full max-w-[28rem] lg:max-w-none print:hidden">
            <SeoDiagram />
          </PlateDiagram>
        }
      />

      <section aria-label="Run an audit" className="pt-12 pb-section lg:pt-16">
        <Container>
          <div className="lg:max-w-none">
            <SeoAuditTool />
          </div>
        </Container>
      </section>

      <div className="print:hidden">
        <ServiceSection id="what-it-checks" title="What the audit checks" intro="A free technical SEO audit of one page and the site-wide signals behind it, each finding with the reason it matters and what to do about it.">
          <TextGrid items={CHECKS} />
        </ServiceSection>

        <ServiceSection id="what-sets-it-apart" title="What sets it apart" className="bg-paper-raised">
          <TextGrid items={DIFFERENT} />
        </ServiceSection>

        <ServiceSection id="methodology" title="How it works" intro="One page is fetched as a crawler would, then robots.txt, the sitemap, the http and www versions of the domain and a sample of links. Google PageSpeed Insights measures speed. Nothing is stored.">
          <LinkList
            items={[
              { href: `${PATH}/methodology`, title: "The full methodology", reason: "Every check, how it is judged, the scoring weights and caps, the AI crawlers covered and the Google documentation behind each rule." },
              { href: "/services/seo", title: "Technical SEO, done for you", reason: "The audit reads one page. Our SEO work covers the whole site and measures the result in Search Console." },
            ]}
          />
        </ServiceSection>

        <ServiceSection id="questions" title="Questions" className="bg-paper-raised">
          <FaqList items={FAQ} />
        </ServiceSection>

        <ArticleEnd
          related={[]}
          title="A page is a start. The site is the job."
          lede="We audit every page, fix what holds the site back, and report what changes in Search Console."
          cta="Talk to us about SEO"
        />
      </div>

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
