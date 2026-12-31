import type { Metadata } from "next";
import { ArticleEnd } from "@/components/insights/ArticleEnd";
import { ServiceSection, TextGrid } from "@/components/services/ServiceBlocks";
import { JsonLdScripts, breadcrumbJsonLd } from "@/components/services/structured-data";
import { PageHeader } from "@/components/system/PageHeader";
import { SiteShell } from "@/components/templates/SiteShell";
import { SITE_URL } from "@/lib/constants";
import { getSiteChrome } from "@/lib/content/read";
import { pageMetadata } from "@/lib/metadata";
import { SHARE_IMAGE } from "@/lib/seo-audit/share";
import { CRAWLERS } from "@/lib/seo-audit/crawlers";
import { PAGES_PER_DAY, RECHECKS_PER_DAY, SAVED_HOURS } from "@/lib/seo-audit/limits";
import { METHOD_SECTIONS, METHOD_UPDATED } from "@/lib/seo-audit/methodology";
import { CATEGORIES, CRITICAL_CAP, EXCELLENT_MIN, GOOD_MIN, MANY_PROBLEMS_CAP, MOBILE_CAP, NOT_EXCELLENT_CAP, NOT_GOOD_CAP, PROBLEMS_FOR_MANY, PROBLEMS_FOR_SEVERAL, RECOMMENDATIONS_FOR_NOT_EXCELLENT, RECOMMENDATIONS_FOR_NOT_GOOD, RECOMMENDATIONS_FOR_SEVERAL, SEVERAL_ISSUES_CAP, SLOW_CAP } from "@/lib/seo-audit/score";

/*
 * How the free SEO audit works, check by check: rendered from lib/seo-audit/methodology.ts (the
 * checks), lib/seo-audit/score.ts (the weights) and lib/seo-audit/crawlers.ts (the AI crawlers), so the
 * page describes what the engine actually does. Each finding in a report links to its #check-<id>.
 */

const PATH = "/tools/seo-audit/methodology";
const TOOL = "/tools/seo-audit";
const TITLE = "How our SEO audit works: checks and scoring";
const DESCRIPTION = "Every check our free SEO audit makes, how each is judged and scored, the AI crawlers it covers, its limits, and the Google documentation behind each rule.";

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getSiteChrome();
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: PATH, image: SHARE_IMAGE }, settings);
}

const OUTCOMES = [
  { title: "Problem", body: "Confirmed: search engines or visitors are affected now, such as noindex, a 404 or a page Googlebot is blocked from. Earns no credit." },
  { title: "Improve", body: "A recommendation worth acting on, such as a missing meta description or images without alt text. Earns half credit." },
  { title: "Note", body: "An observation, not scored: title length, word count, recommended structured data properties, opting out of AI training." },
  { title: "Not checked", body: "We couldn't complete the check: bot protection answered, a link refused automated requests, robots.txt didn't answer. Never held against the page." },
];

const LIMITS = [
  { title: "One page, not the whole site", body: "Problems that only show across many pages (duplicate titles, orphan pages, internal link depth) need a full crawl." },
  { title: "HTML as served", body: "JavaScript isn't run. If the content appears only after it runs, the audit says so rather than guessing what a renderer would see." },
  { title: "Our server, not Google's", body: "Response times are measured once from our server. Firewalls may treat our request differently from Googlebot's, which is why bot protection is reported as not checked." },
  { title: "Permission, not access", body: "robots.txt says what a crawler is allowed to do. Whether a firewall lets it through can only be seen by the crawler itself, so the audit never claims a crawler can reach a page." },
  { title: "Eligibility, not a guarantee", body: "Structured data with every required property can earn a rich result; Google decides whether to show one. Nothing here measures rankings." },
  { title: "Misuse", body: "When someone uses the tool to probe a website instead of checking a page, we stop visiting that website for them, and the results they see may not be real." },
  { title: "Addresses without the “?”", body: "Anything after a “?” is left out of the address, and links, sitemaps and redirects that need one are not opened. An image is tested without it, and only counted when it loads." },
  { title: "A few pages a day, saved for a day", body: `Each website gets ${PAGES_PER_DAY} different pages in ${SAVED_HOURS} hours, counted across everyone. A report is shown again for ${SAVED_HOURS} hours instead of visiting the site, and “Check again” makes a new one up to ${RECHECKS_PER_DAY} times a day per website. We also keep a short record of each audit (the address, the score and when).` },
];

const ROLE_LABEL = { search: "Search", user: "Fetches when someone asks", training: "Model training" } as const;

export default function MethodologyPage() {
  const url = `${SITE_URL}${PATH}`;
  const scored = CATEGORIES.filter((c) => c.weight > 0);
  const unscored = CATEGORIES.filter((c) => c.weight === 0);
  const updated = new Date(`${METHOD_UPDATED}T12:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });
  return (
    <SiteShell>
      <PageHeader
        kicker="Free SEO audit tool"
        title="How the audit works"
        lede="Every check our free SEO audit makes, how it is judged and scored, and where each rule comes from. Only what the tool actually does is described here."
        compact
      >
        <p className="text-small text-ink-muted">
          Last reviewed <time dateTime={METHOD_UPDATED}>{updated}</time>.{" "}
          <a href={TOOL} className="text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700">
            Run the audit
          </a>
        </p>
      </PageHeader>

      <ServiceSection id="outcomes" title="What a finding means" intro="Every finding says how sure we are, in words as well as colour.">
        <TextGrid items={OUTCOMES} />
      </ServiceSection>

      <ServiceSection
        id="scoring"
        title="How the score is worked out"
        className="bg-paper-raised"
        intro={`Within a category, each scored check earns its weight in full when it passes, half when it is worth improving and nothing for a confirmed problem. Meeting the bare minimum earns nothing: answering 200, allowing indexing, letting Googlebot in and using HTTPS are requirements every live site meets, so passing them adds no credit (failing them costs). The overall score weights the categories below, and caps keep the label honest when an average would flatter. The labels are ${EXCELLENT_MIN}+ Excellent, ${GOOD_MIN}–${EXCELLENT_MIN - 1} Good, 50–${GOOD_MIN - 1} Needs work and under 50 Poor. A critical problem (confirmed: Google can't read or index the page, because of an error status, a robots.txt block, noindex, a passed expiry date or a proven soft 404) caps the score at ${CRITICAL_CAP}; ${PROBLEMS_FOR_MANY} or more confirmed problems at ${MANY_PROBLEMS_CAP}; a page not set up for phones (no viewport) at ${MOBILE_CAP}; a slow site (poor Core Web Vitals for real visitors, or a Lighthouse mobile score under 50) at ${SLOW_CAP}; ${PROBLEMS_FOR_SEVERAL} or more confirmed problems, ${RECOMMENDATIONS_FOR_SEVERAL} or more things to improve, or a page with almost no text at ${SEVERAL_ISSUES_CAP}. “Good” needs no confirmed problem and fewer than ${RECOMMENDATIONS_FOR_NOT_GOOD} things to improve (otherwise ${NOT_GOOD_CAP}); “Excellent” fewer than ${RECOMMENDATIONS_FOR_NOT_EXCELLENT} (otherwise ${NOT_EXCELLENT_CAP}). When several caps apply, the lowest one counts. Caps count separate faults: one fault that several checks notice, such as a slow page in the lab and in real visits, counts once. The report says when a cap applies, why, and which findings caused it. When something may keep the page out of Google but we can't confirm it (a canonical naming another page, a robots.txt we couldn't read), it doesn't cap the score, but the report says “Indexing not confirmed” instead of “Good” or “Excellent”. When bot protection answers instead of the page, nothing is worked out from the challenge page: the site-wide checks and Google's speed data give a partial score, never above ${NOT_GOOD_CAP}, and without speed data there is no score.`}
      >
        <table className="w-full border-b border-line text-small">
          <caption className="sr-only">Category weights in the overall score</caption>
          <thead>
            <tr className="text-left text-ink-muted">
              <th scope="col" className="py-3 font-normal">
                Category
              </th>
              <th scope="col" className="py-3 text-right font-normal">
                Weight
              </th>
            </tr>
          </thead>
          <tbody>
            {scored.map((c) => (
              <tr key={c.key} className="border-t border-line">
                <th scope="row" className="py-3 text-left font-normal text-ink">
                  <a href={`#${c.key}`} className="hover:text-cobalt-700">
                    {c.label}
                  </a>
                </th>
                <td className="py-3 text-right text-ink tabular-nums">{c.weight}%</td>
              </tr>
            ))}
            {unscored.map((c) => (
              <tr key={c.key} className="border-t border-line">
                <th scope="row" className="py-3 text-left font-normal text-ink">
                  <a href={`#${c.key}`} className="hover:text-cobalt-700">
                    {c.label}
                  </a>
                </th>
                <td className="py-3 text-right text-ink-muted">Reported, not scored</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-6 max-w-measure text-body text-pretty text-ink-soft">
          Crawling and indexing weighs most because nothing else matters if a page can&rsquo;t be indexed. Speed is weighted below content because Google uses real visitors&rsquo; Core Web Vitals as one signal among many. Social sharing isn&rsquo;t search, and no single number can honestly sum up AI visibility, so both are reported without a score. When PageSpeed Insights doesn&rsquo;t answer, the remaining categories share the weight.
        </p>
      </ServiceSection>

      {METHOD_SECTIONS.map((section, i) => (
        <ServiceSection key={section.key} id={section.key} title={section.title} intro={section.intro} className={i % 2 === 1 ? "bg-paper-raised" : undefined}>
          <div className="border-b border-line">
            {section.checks.map((check) => (
              <div key={check.ids[0]} id={`check-${check.ids[0]}`} className="scroll-mt-28 border-t border-line py-6">
                {check.ids.slice(1).map((id) => (
                  <span key={id} id={`check-${id}`} className="block scroll-mt-28" aria-hidden />
                ))}
                <h3 className="text-body font-medium text-ink">{check.name}</h3>
                <p className="mt-2 max-w-measure text-small text-pretty text-ink-soft">{check.judged}</p>
                {check.source ? (
                  <p className="mt-2 text-small">
                    <a href={check.source.href} className="text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700" rel="noopener">
                      {check.source.label}
                    </a>
                  </p>
                ) : null}
              </div>
            ))}
          </div>
          {section.key === "access" ? (
            <div className="mt-10">
              <h3 className="text-body font-medium text-ink">The crawlers covered</h3>
              <p className="mt-2 max-w-measure text-small text-pretty text-ink-soft">From each provider&rsquo;s own documentation. Training and search are controlled separately: blocking one says nothing about the other.</p>
              <table className="mt-4 w-full border-b border-line text-small">
                <caption className="sr-only">Crawlers whose robots.txt permissions the audit reports</caption>
                <thead>
                  <tr className="text-left text-ink-muted">
                    <th scope="col" className="py-3 pr-4 font-normal">
                      Crawler
                    </th>
                    <th scope="col" className="py-3 pr-4 font-normal">
                      Kind
                    </th>
                    <th scope="col" className="py-3 font-normal">
                      What it does
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {CRAWLERS.map((c) => (
                    <tr key={c.token} className="border-t border-line align-top">
                      <th scope="row" className="py-3 pr-4 text-left font-normal text-ink">
                        <a href={c.source} rel="noopener" className="underline decoration-line-strong underline-offset-2 hover:text-cobalt-700">
                          {c.token}
                        </a>
                        <span className="block text-ink-muted">{c.provider}</span>
                      </th>
                      <td className="py-3 pr-4 text-ink-soft">{ROLE_LABEL[c.role]}</td>
                      <td className="py-3 text-pretty text-ink-soft">
                        {c.purpose}
                        {c.note ? <span className="mt-1 block text-ink-muted">{c.note}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </ServiceSection>
      ))}

      <ServiceSection id="limits" title="What it can't tell you">
        <TextGrid items={LIMITS} />
      </ServiceSection>

      <ArticleEnd related={[]} title="Want the whole site checked?" lede="The audit reads one page. Our technical SEO work covers every page, fixes what holds the site back and measures the change in Search Console." cta="Talk to us about SEO" />

      <JsonLdScripts
        data={[
          {
            "@context": "https://schema.org",
            "@type": "TechArticle",
            "@id": `${url}#article`,
            headline: "How the Chinvat Bridge SEO audit works",
            description: DESCRIPTION,
            url,
            dateModified: METHOD_UPDATED,
            inLanguage: "en-GB",
            author: { "@id": `${SITE_URL}/#organization` },
            publisher: { "@id": `${SITE_URL}/#organization` },
            about: { "@id": `${SITE_URL}${TOOL}#app` },
          },
          breadcrumbJsonLd([
            { name: "SEO audit", path: TOOL },
            { name: "Methodology", path: PATH },
          ]),
        ]}
      />
    </SiteShell>
  );
}
