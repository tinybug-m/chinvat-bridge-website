import type { Metadata } from "next";
import { Team } from "@/components/about/Team";
import { ArticleEnd } from "@/components/insights/ArticleEnd";
import { JsonLdScripts, breadcrumbJsonLd } from "@/components/services/structured-data";
import { Container } from "@/components/system/Container";
import { PageHeader } from "@/components/system/PageHeader";
import { RowLink } from "@/components/system/RowLink";
import { TextLink } from "@/components/system/TextLink";
import { SiteShell } from "@/components/templates/SiteShell";
import { TEAM } from "@/data/team";
import { SITE_URL } from "@/lib/constants";
import { getSiteChrome } from "@/lib/content/read";
import { pageMetadata } from "@/lib/metadata";

/* Who we are. The people are in src/data/team.ts; like /work, the page is code, not content. */

const PATH = "/about";
const TITLE = "About us: the people behind the work";
const DESCRIPTION =
  "Chinvat Bridge is a UK-based technology consultancy of four people, working on AI integration, workflow automation, custom software and technical SEO.";

const SERVICES = [
  { href: "/services/ai-integration", title: "AI integration", meta: "Putting AI to work inside the tools and tasks you already have." },
  { href: "/services/workflow-automation", title: "Workflow automation", meta: "Connecting your systems so routine work stops being done by hand." },
  { href: "/services/custom-software", title: "Custom software", meta: "Building the tool when nothing off the shelf fits." },
  { href: "/services/seo", title: "Technical SEO", meta: "Making your website easier to find, read and use." },
];

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getSiteChrome();
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: PATH }, settings);
}

export default function AboutPage() {
  return (
    <SiteShell>
      <PageHeader
        kicker="About us"
        title="Four people who build the way across."
        lede="Chinvat Bridge is a UK-based technology consultancy. We help businesses use AI, automation, software and SEO to work better and grow, wherever they are."
        ruled={false}
      />

      <Team />

      <section aria-labelledby="name-title" className="border-t border-line bg-haze py-section">
        <Container className="grid grid-cols-1 gap-y-8 lg:grid-cols-12 lg:gap-x-6">
          <h2 id="name-title" className="max-w-[14ch] font-display text-heading font-medium text-balance text-ink lg:col-span-5">
            Why we’re named after a bridge
          </h2>
          <div className="flex max-w-measure flex-col gap-5 text-lede text-pretty text-ink-soft lg:col-span-6 lg:col-start-7">
            <p>
              In ancient Persian tradition, the Chinvat Bridge is the crossing where a person’s own conscience meets
              them.
            </p>
            <p>
              We borrow the idea, not the religion: look honestly at how a business works today, then build the way to
              how it could work tomorrow.
            </p>
            <p className="text-body">
              <TextLink href="/insights/where-the-name-chinvat-bridge-comes-from" prefetch={false}>
                Where the name comes from
              </TextLink>
            </p>
          </div>
        </Container>
      </section>

      <section aria-labelledby="do-title" className="border-t border-line py-section">
        <Container className="grid grid-cols-1 gap-y-8 lg:grid-cols-12 lg:gap-x-6">
          <div className="lg:col-span-5">
            <h2 id="do-title" className="font-display text-heading font-medium text-ink">
              What we do
            </h2>
            <p className="mt-4 max-w-[36ch] text-body text-pretty text-ink-soft">
              You can also see{" "}
              <TextLink href="/work" prefetch={false}>
                our website redesigns
              </TextLink>
              : client work and our own concepts, each with the story of how it was made.
            </p>
          </div>
          <ul className="border-b border-line lg:col-span-6 lg:col-start-7">
            {SERVICES.map((service) => (
              <li key={service.title} className="border-t border-line">
                <RowLink {...service} />
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <ArticleEnd related={[]} title="Tell us what you’re working on." />

      <JsonLdScripts
        data={[
          {
            "@context": "https://schema.org",
            "@type": "AboutPage",
            "@id": `${SITE_URL}${PATH}#page`,
            name: TITLE,
            description: DESCRIPTION,
            url: `${SITE_URL}${PATH}`,
            inLanguage: "en-GB",
            isPartOf: { "@id": `${SITE_URL}/#website` },
            mainEntity: {
              "@type": "Organization",
              "@id": `${SITE_URL}/#organization`,
              member: TEAM.map(({ name, role, profile, affiliation }) => ({
                "@type": "Person",
                name,
                ...(role && { jobTitle: role }),
                ...(profile && { sameAs: [profile.href] }),
                ...(affiliation && { affiliation: { "@type": "CollegeOrUniversity", name: affiliation } }),
              })),
            },
          },
          breadcrumbJsonLd([{ name: "About us", path: PATH }]),
        ]}
      />
    </SiteShell>
  );
}
