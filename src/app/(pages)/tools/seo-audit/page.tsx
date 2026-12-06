import type { Metadata } from "next";
import { SeoDiagram } from "@/components/home/services/diagrams";
import { PlateDiagram } from "@/components/home/services/PlateDiagram";
import { ArticleEnd } from "@/components/insights/ArticleEnd";
import { SeoAuditTool } from "@/components/seo-audit/SeoAuditTool";
import { FaqList, ServiceSection, TextGrid } from "@/components/services/ServiceBlocks";
import { JsonLdScripts, breadcrumbJsonLd } from "@/components/services/structured-data";
import { Container } from "@/components/system/Container";
import { PageHeader } from "@/components/system/PageHeader";
import { SiteShell } from "@/components/templates/SiteShell";
import { SITE_NAME, SITE_URL } from "@/lib/constants";
import { getSiteChrome } from "@/lib/content/read";
import { pageMetadata } from "@/lib/metadata";

/*
 * The free SEO audit tool. The page is static; the audit runs through app/api/seo-audit (engine in
 * src/lib/seo-audit). The copy below the tool is the page's indexable content: what the audit
 * checks, how it scores, and its limits, so the page is useful before anyone runs it.
 */

const PATH = "/tools/seo-audit";
const TITLE = "Free SEO audit tool";
const DESCRIPTION =
  "Check any page for the issues that hold it back in search: indexing, titles, headings, links, images, structured data, Core Web Vitals and more. Free, instant, no sign-up.";

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getSiteChrome();
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: PATH }, settings);
}

const CHECKS = [
  {
    title: "Crawling and indexing",
    body: "Status codes, redirect chains, robots.txt rules for Googlebot and Bing, noindex in tags and headers, canonical URLs, hreflang and your XML sitemap.",
  },
  {
    title: "On-page content",
    body: "Title and meta description length, a single clear H1, a heading outline with no skipped levels, enough text to answer the search, and the page language.",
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
    body: "Internal and external links, links with no text or vague text, nofollow on your own links, and a sample of links tested for errors.",
  },
  {
    title: "Images, structured data and sharing",
    body: "Alt text and dimensions, lazy loading, schema.org JSON-LD with the properties rich results need, and Open Graph and X cards for shared links.",
  },
];

const FAQ = [
  {
    question: "How is the score worked out?",
    answer:
      "Each check passes, needs work or fails, and counts by how much it matters. Categories are weighted by their effect on search: crawling and indexing counts most, social tags least. A page that can't be indexed at all (blocked, noindex or an error) scores 40 at most, however tidy the rest is.",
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
      "No. The report is built for you and not stored. A shareable link simply runs the audit again. To protect the sites being checked, each visitor and each site can be audited a limited number of times per hour.",
  },
];

export default function SeoAuditPage() {
  const url = `${SITE_URL}${PATH}`;
  return (
    <SiteShell>
      <PageHeader
        kicker="Free tool"
        title="SEO audit"
        lede="Enter a page and see what stops it ranking: the checks a technical SEO consultant runs first, scored and explained in plain English."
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
        <ServiceSection id="what-it-checks" title="What the audit checks" intro="More than forty checks across eight areas, each with the reason it matters and what to do about it.">
          <TextGrid items={CHECKS} />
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
