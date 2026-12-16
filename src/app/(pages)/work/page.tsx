import type { Metadata } from "next";
import { ArticleEnd } from "@/components/insights/ArticleEnd";
import { JsonLdScripts, breadcrumbJsonLd } from "@/components/services/structured-data";
import { SiteShell } from "@/components/templates/SiteShell";
import { WorkFilm } from "@/components/work/WorkFilm";
import { CASE_STUDIES } from "@/data/case-studies";
import { getSiteChrome } from "@/lib/content/read";
import { pageMetadata } from "@/lib/metadata";

/* Every project in src/data/case-studies.ts, one full screen of film each. */

const PATH = "/work";
const TITLE = "Website redesigns: our work";
const DESCRIPTION = "Website redesigns by Chinvat Bridge, a bilingual London law firm, a Bedfordshire funeral director, a skincare clinic and a Florida car dealership, each with the full story of how it was made.";

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getSiteChrome();
  return pageMetadata({ title: TITLE, description: DESCRIPTION, path: PATH }, settings);
}

export default function WorkPage() {
  return (
    <SiteShell>
      <h1 className="sr-only">{TITLE}</h1>
      <WorkFilm studies={CASE_STUDIES} />
      <ArticleEnd related={[]} />
      <JsonLdScripts data={[breadcrumbJsonLd([{ name: "Work", path: PATH }])]} />
    </SiteShell>
  );
}
