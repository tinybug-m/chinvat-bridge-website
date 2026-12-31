import type { Metadata } from "next";
import type { SiteSettings } from "./content/schema";
import { SITE_NAME } from "./constants";

/**
 * Open Graph fields every page shares. Next merges metadata shallowly, so a page that sets its own
 * openGraph replaces the layout's whole object, the file-based share image (app/opengraph-image.png)
 * included; such a page spreads these in to keep the image, site name and locale.
 */
export const SHARED_OPEN_GRAPH = {
  siteName: SITE_NAME,
  locale: "en_GB",
  images: [
    {
      url: "/opengraph-image.png",
      width: 1200,
      height: 630,
      // Same text as app/opengraph-image.alt.txt.
      alt: "Chinvat Bridge: AI, automation, software and SEO. The mark is split down its axis, flat ink on one side and iridescent glass on the other.",
    },
  ],
} satisfies NonNullable<Metadata["openGraph"]>;

/** SHARED_OPEN_GRAPH with the site name and image alt from settings:site. */
export function sharedOpenGraph(settings: Pick<SiteSettings, "siteName" | "ogImageAlt">) {
  return {
    ...SHARED_OPEN_GRAPH,
    siteName: settings.siteName,
    images: [{ ...SHARED_OPEN_GRAPH.images[0], alt: settings.ogImageAlt }],
  } satisfies NonNullable<Metadata["openGraph"]>;
}

/** Google cuts a longer title off in its results. */
const TITLE_MAX = 65;

/** A page's <title>: the layout adds the site name, except where that would make it too long to show. */
export function documentTitle(title: string, siteName: string = SITE_NAME): NonNullable<Metadata["title"]> {
  return `${title} — ${siteName}`.length > TITLE_MAX ? { absolute: title } : title;
}

interface PageMetadataInput {
  /** The page's own title; the site name is added in <title> when it fits (documentTitle). */
  title: string;
  description: string;
  /** Path of the page, e.g. "/pricing"; resolved against metadataBase. */
  path: string;
  /** A share image of the page's own (1200×630), instead of the site's. */
  image?: { url: string; alt: string };
}

/**
 * Title, description, canonical, Open Graph and Twitter for an inner page. Both social objects
 * are set in full, since a page that leaves one out inherits the root layout's, which describes
 * the homepage. The Twitter card takes its image from openGraph (Next fills it in).
 */
export function pageMetadata({ title, description, path, image }: PageMetadataInput, settings?: Pick<SiteSettings, "siteName" | "ogImageAlt">): Metadata {
  const socialTitle = `${title} — ${settings?.siteName ?? SITE_NAME}`;
  const shared = settings ? sharedOpenGraph(settings) : SHARED_OPEN_GRAPH;
  return {
    title: documentTitle(title, settings?.siteName),
    description,
    alternates: { canonical: path },
    openGraph: { ...shared, ...(image ? { images: [{ ...image, width: 1200, height: 630 }] } : {}), type: "website", url: path, title: socialTitle, description },
    twitter: { card: "summary_large_image", title: socialTitle, description },
  };
}
