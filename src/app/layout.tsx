import type { Metadata, Viewport } from "next";
import "./globals.css";
import { REVEAL_RUNTIME } from "@/components/motion/reveal-runtime";
import { AnalyticsUnlessOff } from "@/components/site/AnalyticsSwitch";
import { JourneyRecorder } from "@/components/site/JourneyRecorder";
import { SiteLoader } from "@/components/site/loader/SiteLoader";
import { LOADER_RUNTIME } from "@/components/site/loader/loader-runtime";
import { THEME_RUNTIME } from "@/components/site/theme";
import { LoaderGate } from "@/components/site/loader/LoaderGate";
import { MoveLoader } from "@/components/site/loader/MoveLoader";
import { ShellChromeProvider } from "@/components/site/ShellChromeProvider";
import { shellChrome } from "@/components/site/nav";
import { COMPANY_LINKEDIN_URL, COMPANY_PROFILE_URLS, GA_MEASUREMENT_ID, SITE_URL } from "@/lib/constants";
import { TEAM } from "@/data/team";
import { getSiteChrome } from "@/lib/content/read";
import { archivo, martianMono } from "@/styles/fonts";

/**
 * Light and dark themes: the device's, or the visitor's choice (components/site/theme.ts; dark tokens in styles/tokens.css). Declaring dark
 * support also stops Android in-app browsers (Telegram, Instagram) darkening the page by guesswork.
 */
export const viewport: Viewport = { colorScheme: "light dark" };

/** Site-wide defaults from settings:site; every page refines them. */
export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getSiteChrome();
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: settings.siteTitle,
      template: `%s — ${settings.siteName}`,
    },
    description: settings.siteDescription,
    openGraph: {
      title: settings.siteTitle,
      description: settings.siteDescription,
      url: SITE_URL,
      siteName: settings.siteName,
      locale: "en_GB",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: settings.siteTitle,
      description: settings.siteDescription,
    },
    robots: {
      index: true,
      follow: true,
      // Lets Google show article covers large in Search and Discover.
      "max-image-preview": "large",
    },
    /*
     * Search Console and Bing Webmaster Tools ownership, by meta tag. Only needed if a property is
     * verified with the HTML-tag method rather than DNS (the Domain property uses DNS and needs
     * nothing here). Each tag is emitted only when its variable is set in the environment.
     */
    verification: {
      ...(process.env.GOOGLE_SITE_VERIFICATION && { google: process.env.GOOGLE_SITE_VERIFICATION }),
      ...(process.env.BING_SITE_VERIFICATION && { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } }),
    },
  };
}

const ORGANIZATION_ID = `${SITE_URL}/#organization`;

/** Organization (never LocalBusiness, never a legalName) and WebSite, from settings:site. */
function siteJsonLd(settings: Awaited<ReturnType<typeof getSiteChrome>>["settings"]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ORGANIZATION_ID,
        name: settings.siteName,
        description: `${settings.siteDescription} ${settings.siteOrigin}`,
        url: SITE_URL,
        logo: `${SITE_URL}/brand/chinvat-bridge-mark.png`,
        email: settings.contactEmail,
        areaServed: settings.organization.areaServed,
        address: { "@type": "PostalAddress", addressLocality: "London", addressCountry: settings.organization.addressCountry },
        knowsAbout: settings.organization.knowsAbout,
        sameAs: [COMPANY_LINKEDIN_URL, ...COMPANY_PROFILE_URLS],
        founder: TEAM.filter((person) => person.founder).map(({ name, profile }) => ({
          "@type": "Person",
          name,
          ...(profile && { url: profile.href, sameAs: [profile.href] }),
        })),
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: settings.siteName,
        description: settings.siteDescription,
        inLanguage: "en-GB",
        publisher: { "@id": ORGANIZATION_ID },
      },
    ],
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { settings, navigation } = await getSiteChrome();
  return (
    <html
      lang="en-GB"
      data-scroll-behavior="smooth"
      className="h-full scroll-smooth antialiased"
      // The theme and reveal runtimes mark <html> before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* First, before first paint: light or dark. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_RUNTIME }} />
        <script dangerouslySetInnerHTML={{ __html: REVEAL_RUNTIME }} />
        {/* Before first paint: whether this page view opens with the loader (SiteLoader). */}
        <script dangerouslySetInnerHTML={{ __html: LOADER_RUNTIME }} />
      </head>
      {/* The font variables are here, not on a wrapper, so portalled UI (the menu sheet) and the loader have them too. */}
      <body className={`${archivo.variable} ${martianMono.variable} flex min-h-full flex-col bg-paper font-body text-ink selection:bg-cobalt-700 selection:text-paper`}>
        <SiteLoader />
        {/* The shell's copy for Client Components (the error boundary); server pages read it directly. */}
        <ShellChromeProvider chrome={shellChrome(navigation, settings)}>{children}</ShellChromeProvider>
        {/* Every route, whatever its shell, so "page before contact" is always the real one. */}
        <JourneyRecorder />
        {/* The loader between pages, after a click on a link. */}
        <MoveLoader />
        <script
          type="application/ld+json"
          // Escaped so no string in the data can close the script element.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd(settings)).replace(/</g, "\\u003c") }}
        />
        {/* Last, so it reports the page hydrated after every other component has held the loader. */}
        <LoaderGate />
        {/* Google Analytics on the live site only, unless the visitor turned it off on /privacy; no query strings, nothing from /dashboard or /admin. */}
        {GA_MEASUREMENT_ID && process.env.VERCEL_ENV === "production" && <AnalyticsUnlessOff id={GA_MEASUREMENT_ID} />}
      </body>
    </html>
  );
}
