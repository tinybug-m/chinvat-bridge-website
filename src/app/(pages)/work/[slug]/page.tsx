import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLdScripts, breadcrumbJsonLd } from "@/components/services/structured-data";
import { SiteShell } from "@/components/templates/SiteShell";
import { CaseFilm } from "@/components/work/CaseFilm";
import { CASE_STUDIES, caseStudy } from "@/data/case-studies";
import { getSiteChrome } from "@/lib/content/read";
import { SITE_URL } from "@/lib/constants";
import { pageMetadata } from "@/lib/metadata";

/*
 * One project, told as a short film (components/work/CaseFilm.tsx) from src/data/case-studies.ts.
 * Concepts say so under their name. Code-owned, so only the listed slugs exist.
 */

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return CASE_STUDIES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const study = caseStudy(slug);
  if (!study) return {};
  const { settings } = await getSiteChrome();
  const meta = pageMetadata({ title: study.seoTitle, description: study.description, path: `/work/${study.slug}` }, settings);
  // The new homepage is the share image: it is what the case study is about.
  // An unofficial concept must not rank for a business that isn't our client.
  const robots = study.kind === "concept" ? { index: false, follow: true } : meta.robots;
  return { ...meta, robots, openGraph: { ...meta.openGraph, images: [{ url: study.after.desktop.src, width: 1440, height: 900, alt: study.after.desktop.alt }] } };
}

export default async function CaseStudyPage({ params }: PageProps) {
  const { slug } = await params;
  const study = caseStudy(slug);
  if (!study) notFound();

  return (
    <SiteShell>
      <CaseFilm study={study} />
      <JsonLdScripts
        data={[
          ...(study.kind === "client"
            ? [
                {
                  "@type": "Article",
                  "@id": `${SITE_URL}/work/${study.slug}#article`,
                  headline: study.title,
                  description: study.description,
                  image: `${SITE_URL}${study.after.desktop.src}`,
                  mainEntityOfPage: `${SITE_URL}/work/${study.slug}`,
                  author: { "@id": `${SITE_URL}/#organization` },
                  publisher: { "@id": `${SITE_URL}/#organization` },
                  about: { "@type": "Organization", name: study.name, url: study.live?.href },
                },
              ]
            : []),
          breadcrumbJsonLd([
            { name: "Work", path: "/work" },
            { name: study.name, path: `/work/${study.slug}` },
          ]),
        ]}
      />
    </SiteShell>
  );
}
