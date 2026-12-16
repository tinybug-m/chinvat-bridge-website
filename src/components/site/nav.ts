import type { Navigation, SiteSettings } from "@/lib/content/schema";

export interface SiteLink {
  label: string;
  href: string;
  /** Homepage section that lights this link in the header, when the href is a page rather than its anchor. */
  section?: string;
}

/**
 * What the header, mobile menu and footer render, from navigation:main and settings:site. The link
 * labels and targets are content; which homepage section each header link lights, the prefetch
 * policy and the section aliases below are code.
 */
export interface ShellChrome {
  /** Homepage chapters, in page order: all in the footer, menuSections() of them in the header. Insights goes to /insights but lights for the #insights teaser. */
  sections: SiteLink[];
  pricing: SiteLink;
  login: SiteLink;
  contact: SiteLink;
  /** One link per discipline, to its service page, named as the page names its service. */
  disciplines: SiteLink[];
  contactEmail: string;
  eyebrow: string;
  header: SiteSettings["header"];
  footer: SiteSettings["footer"];
}

/** Section keys navigation:main may still list whose homepage section is gone. */
const REMOVED_SECTIONS = new Set<string>(["about"]);

export function shellChrome(navigation: Navigation, settings: SiteSettings): ShellChrome {
  const link = ({ label, href }: { label: string; href: string }): SiteLink => ({ label, href });
  return {
    // The homepage no longer has an About section (removed 27 Nov 2026); a published link to it would go nowhere.
    sections: navigation.sections
      .filter((s) => !REMOVED_SECTIONS.has(s.key))
      .map((s) => ({ label: s.label, href: s.href, section: s.key })),
    pricing: link(navigation.pricing),
    login: link(navigation.login),
    contact: link(navigation.contact),
    disciplines: navigation.disciplines.map(link),
    contactEmail: settings.contactEmail,
    eyebrow: settings.eyebrow,
    header: settings.header,
    footer: settings.footer,
  };
}

/** The free SEO audit is a code-owned page (app/(pages)/tools/seo-audit), so its link is code, not content. */
export const SEO_AUDIT_LINK: SiteLink = { label: "Free SEO audit", href: "/tools/seo-audit" };

/** The About page is code-owned too (app/(pages)/about). In the footer and mobile menu; the desktop header has no room for it. */
export const ABOUT_LINK: SiteLink = { label: "About us", href: "/about" };

/** Homepage chapters linked from the footer only, to keep the header and mobile menu short. */
const FOOTER_ONLY_SECTIONS = new Set(["approach"]);

/** The chapters the header and mobile menu list. */
export const menuSections = (chrome: ShellChrome) => chrome.sections.filter((link) => !FOOTER_ONLY_SECTIONS.has(sectionOf(link)));

/** The homepage section id a header link stands for. */
export const sectionOf = (link: SiteLink) => link.section ?? link.href.split("#")[1];

/**
 * Prefetch setting for links in the new header, menu and footer: off. A hash link on the homepage
 * would prefetch the page onto itself, and the inner pages load on click rather than on sight.
 */
export const prefetchFor = (href: string) => (href.startsWith("/#") || href !== "/" ? false : undefined);
