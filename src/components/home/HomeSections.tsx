import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { Bridge } from "@/components/home/bridge/Bridge";
import { Capabilities } from "@/components/home/capabilities/Capabilities";
import { Insights } from "@/components/home/insights/Insights";
import { Method } from "@/components/home/method/Method";
import { Services } from "@/components/home/services/Services";
import { Work } from "@/components/home/work/Work";
import { SiteShell } from "@/components/site/SiteShell";
import { getPage, getSiteChrome } from "@/lib/content/read";

/*
 * The homepage, from page:/ (a fixed sequence of nine blocks, which the energy wire is routed through)
 * and the shared collections. Diagrams, plates and geometry stay in the components, keyed by the
 * collections' stable keys. The page gives the hero and the contact section (the Windy Pup ones); their
 * blocks are read there. The About block (index 6) is still in page:/ but no longer rendered.
 */
export async function HomeSections({ hero, contact }: { hero: ReactNode; contact: ReactNode }) {
  const [page, chrome] = await Promise.all([getPage("/"), getSiteChrome()]);
  if (!page || page.data.template !== "home") notFound();
  const [, services, work, approach, method, capabilities] = page.data.blocks;

  return (
    <SiteShell>
      {hero}
      <Services heading={services.heading} services={chrome.services.items} />
      <Work content={work} projects={chrome.workProjects.items} />
      <Bridge content={approach} />
      <Method content={method} steps={chrome.processSteps.items} />
      <Capabilities content={capabilities} items={chrome.capabilities.items} />
      {/* The teaser belongs to the insights stream; its block (insights_teaser) is in page:/ for it to adopt. */}
      <Insights />
      {contact}
    </SiteShell>
  );
}
