import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomeSections } from "@/components/home/HomeSections";
import { HomeContact } from "@/components/windy-pop/variants/contact/HomeContact";
import { OpenHero } from "@/components/windy-pop/variants/open/OpenHero";
import { PupHome } from "@/components/windy-pop/variants/open/PupHome";
import { WindyPopSkin } from "@/components/windy-pop/WindyPopStage";
import { DEFAULT_LOOK } from "@/components/windy-pop/looks";
import { getPage, getSiteChrome } from "@/lib/content/read";
import { isChatAvailable } from "@/lib/windy-pop/availability";

/**
 * The title and description are the layout's defaults (settings:site); the canonical lives here, not
 * in the root layout, where every page without its own would inherit it.
 */
export async function generateMetadata(): Promise<Metadata> {
  const page = await getPage("/");
  return {
    alternates: { canonical: "/" },
    ...(page?.data.seo.robots === "noindex" && { robots: { index: false, follow: true } }),
  };
}

/**
 * The homepage, with the Windy Pup hero (docs/WINDY_PUP.md): the dog opens the page on the pup loader
 * (components/site/loader) and walks into the hero. The copy is the homepage document's hero block.
 */
export default async function Home() {
  const [page, chrome] = await Promise.all([getPage("/"), getSiteChrome()]);
  const hero = page?.data.template === "home" ? page.data.blocks[0] : null;
  if (hero?.type !== "hero") notFound();
  const { titleLines, lede, primaryCta, secondaryCta } = hero;
  return (
    <WindyPopSkin skin={DEFAULT_LOOK}>
      <PupHome chat={isChatAvailable()}>
        <HomeSections
          hero={<OpenHero content={{ eyebrow: chrome.settings.eyebrow, titleLines, lede, primaryCta, secondaryCta }} />}
          contact={<HomeContact />}
        />
      </PupHome>
    </WindyPopSkin>
  );
}
