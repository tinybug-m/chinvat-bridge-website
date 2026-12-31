import type { Metadata } from "next";
import { ServiceSection, TextGrid } from "@/components/services/ServiceBlocks";
import { JsonLdScripts, breadcrumbJsonLd } from "@/components/services/structured-data";
import { PageHeader } from "@/components/system/PageHeader";
import { SiteShell } from "@/components/templates/SiteShell";
import { CONTACT_EMAIL, SITE_URL } from "@/lib/constants";
import { getSiteChrome } from "@/lib/content/read";
import { pageMetadata } from "@/lib/metadata";
import { PAGES_PER_DAY, RECHECKS_PER_DAY, SAVED_HOURS } from "@/lib/seo-audit/limits";
import { BOT_TOKEN } from "@/lib/seo-audit/politeness";
import { SHARE_IMAGE } from "@/lib/seo-audit/share";
import { DIRECTORY_PATH } from "@/lib/seo-audit/web-bot-auth";

/*
 * About the audit's checker, for the owners of sites it visits (its User-Agent links here) and for
 * Cloudflare, whose approval rests on it. Every promise is kept in lib/seo-audit/politeness.ts, fetch.ts
 * and run.ts: change them together.
 */

const PATH = "/tools/seo-audit/bot";
const TOOL = "/tools/seo-audit";
const TITLE = `${BOT_TOKEN}: our SEO audit checker`;
const DESCRIPTION = "What the Chinvat Bridge SEO audit checker does when it visits a website, how to recognise its requests, and how to allow, slow down or block it.";
const LINK = "text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700";

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getSiteChrome();
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: PATH, image: SHARE_IMAGE }, settings);
}

const BEHAVIOUR = [
  { title: "It comes when someone asks", body: "Each visit starts with a person entering an address in our free SEO audit. It never crawls on a schedule or works through a whole site." },
  { title: "It reads very little", body: `The page entered, robots.txt, the sitemap, and a sample of links, images and pages to see whether they work. No website gets more than ${PAGES_PER_DAY} different pages and ${PAGES_PER_DAY + RECHECKS_PER_DAY} audits in 24 hours, whoever asks.` },
  { title: "It never sends a query", body: "Anything after a “?” in an address is left out, and links, images, sitemaps and redirects that need one are not opened." },
  { title: "It obeys robots.txt", body: "On every site it requests pages from. It follows the rules for its own name, or the rules for all crawlers when there are none. If robots.txt fails to load, it reads only the page entered and the sitemap, and skips the sample." },
  { title: "It slows down when asked", body: "Crawl-delay spaces out the sampled requests. After a 429 (too many requests) it makes no more requests to that site during the audit, apart from reading robots.txt." },
  { title: "It never pretends", body: "It always gives its real name. It doesn’t imitate a browser or a search engine, solve bot challenges or hide where it comes from." },
  { title: "It keeps almost nothing", body: `A short record of each audit: the address, the score and when. The report, which quotes the page’s title, headings and similar details, is shown again for ${SAVED_HOURS} hours and then deleted when another audit is saved. The page itself isn’t stored, and nothing is sold or used to train AI.` },
];

function Code({ children }: { children: string }) {
  return <pre className="mt-4 border border-line bg-paper-raised p-4 font-label text-small break-all whitespace-pre-wrap text-ink">{children}</pre>;
}

export default function BotPage() {
  return (
    <SiteShell>
      <PageHeader
        kicker="Free SEO audit tool"
        title="Our audit checker"
        lede={`${BOT_TOKEN} is the program that reads a web page when someone runs our free SEO audit. This is what it does and how to control it.`}
        compact
      >
        <p className="text-small text-ink-muted">
          <a href={TOOL} className={LINK}>
            See the audit tool
          </a>
        </p>
      </PageHeader>

      <ServiceSection id="behaviour" title="What it does on your site">
        <TextGrid items={BEHAVIOUR} />
      </ServiceSection>

      <ServiceSection id="recognise" title="How to recognise it" className="bg-paper-raised" intro="A name is easy to copy, so its requests are signed as well.">
        <h3 className="text-body font-medium text-ink">User agent</h3>
        <Code>{`${BOT_TOKEN}/1.0 (+${SITE_URL}${PATH})`}</Code>
        <h3 className="mt-8 text-body font-medium text-ink">Signature</h3>
        <p className="mt-2 max-w-measure text-body text-pretty text-ink-soft">
          Requests carry an Ed25519 signature (HTTP Message Signatures, used as Web Bot Auth). Check it against our public key:
        </p>
        <Code>{`${SITE_URL}${DIRECTORY_PATH}`}</Code>
      </ServiceSection>

      <ServiceSection id="control" title="Allow it or block it" intro="Add one of these to your robots.txt. It applies from the next audit.">
        <h3 className="text-body font-medium text-ink">Let it in</h3>
        <Code>{`User-agent: ${BOT_TOKEN}\nAllow: /`}</Code>
        <h3 className="mt-8 text-body font-medium text-ink">Slow it down (seconds between sampled requests)</h3>
        <Code>{`User-agent: ${BOT_TOKEN}\nCrawl-delay: 5`}</Code>
        <h3 className="mt-8 text-body font-medium text-ink">Keep it out</h3>
        <Code>{`User-agent: ${BOT_TOKEN}\nDisallow: /`}</Code>
        <p className="mt-8 max-w-measure text-body text-pretty text-ink-soft">
          If a firewall such as Cloudflare turns it away, robots.txt won&rsquo;t change that: allow it in the firewall&rsquo;s own settings. An audit also asks Google PageSpeed Insights to test the page. Those requests come from Google, not from this checker.
        </p>
      </ServiceSection>

      <ServiceSection id="contact" title="Something wrong?" className="bg-paper-raised">
        <p className="max-w-measure text-body text-pretty text-ink-soft">
          If it has caused a problem on your site, tell us which site and when, and we&rsquo;ll look into it:{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={LINK}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </ServiceSection>

      <JsonLdScripts
        data={[
          breadcrumbJsonLd([
            { name: "SEO audit", path: TOOL },
            { name: "Our checker", path: PATH },
          ]),
        ]}
      />
    </SiteShell>
  );
}
