export const SITE_NAME = "Chinvat Bridge";
/** The byline on articles the editorial backend signs as the company. */
export const ARTICLE_AUTHOR = "Arshia Ranjbar";
export const ARTICLE_AUTHOR_URL = "https://www.linkedin.com/in/aliranjbardev/";
/** The company's LinkedIn page: Organization `sameAs` and the footer link. Verified profiles only. */
export const COMPANY_LINKEDIN_URL = "https://www.linkedin.com/company/146903527/";
/**
 * Other official company profiles for Organization `sameAs` (entity signals). Verified profiles only:
 * each one was created by the business and links back to this site (checked 14 Dec 2026).
 */
export const COMPANY_PROFILE_URLS = [
  "https://www.crunchbase.com/organization/chinvat-bridge",
  "https://clutch.co/profile/chinvat-bridge",
  "https://github.com/chinvatbridge",
  "https://www.facebook.com/profile.php?id=61597497302040",
  "https://medium.com/@chinvatbridge.tech",
  "https://dev.to/chinvatbridge",
];
/*
 * The site's titles, description and origin story are content now (settings:site, see
 * src/lib/content). SITE_NAME and CONTACT_EMAIL remain for app-owned pages and fallbacks that render
 * outside the content model (checkout, portal, the error boundary, the enquiry email); they must match
 * settings:site.
 */
/**
 * The canonical origin. Production sets NEXT_PUBLIC_SITE_URL; it must be the .com, which is the
 * primary domain and the one the mail runs on (.uk should redirect to it).
 */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.chinvatbridge.com";

export const CONTACT_EMAIL = "artin@chinvatbridge.com";
export const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}`;
