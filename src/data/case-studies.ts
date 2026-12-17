/*
 * The website redesign case studies (/work and /work/<slug>), one per project. Code-owned, like /tools/seo-audit, so
 * the routes, sitemap and screenshots in public/work/<slug>/ can't drift apart.
 *
 * Facts only. Scornik's numbers are Lighthouse medians of 3 runs, measured the same way for both
 * sites: the old site on 6 October 2026 (our audit), the live new site on 14 December 2026. Concepts
 * are always labelled as concepts and never given client results.
 */

export interface Shot {
  src: string;
  alt: string;
}

export interface Screens {
  desktop: Shot;
  mobile: Shot;
}

export interface Measure {
  label: string;
  before: string;
  after: string;
}

export interface CaseStudy {
  slug: "scornik" | "benedict" | "naturaglow" | "jax";
  name: string;
  kind: "client" | "concept";
  /** Who it is for, in a few words. */
  client: string;
  title: string;
  seoTitle: string;
  description: string;
  /** The public site. Absent when a concept has no address we share. */
  live?: { href: string; label: string };
  /** The old site on a phone, for the load times (LoadRace). */
  before?: Shot;
  after: Screens;
  /** What we found on the old site, or the brief when there was none. */
  foundTitle: string;
  found: { title: string; body: string }[];
  /** How the project ran, in order. */
  process: { title: string; body: string }[];
  /** What the new design does differently. */
  changes: { title: string; body: string }[];
  /** The search work, stated as facts anyone can check on the live site. */
  seo?: { title: string; items: { title: string; body: string }[] };
  /** Measured before and after, where we have both. */
  measures?: { intro: string; rows: Measure[]; note: string };
  stack: string[];
}

const W = "/work";

/* In the order they are shown everywhere: the client first, then the concepts, strongest first. */
export const CASE_STUDIES: CaseStudy[] = [
  {
    slug: "scornik",
    name: "Scornik Gerstein LLP",
    kind: "client",
    client: "London law firm, English and Spanish",
    title: "A faster, clearer website for a bilingual London law firm",
    seoTitle: "Scornik Gerstein LLP website redesign: case study",
    description:
      "How we redesigned and rebuilt the website of Scornik Gerstein LLP, a London law firm: from a 15.2 MB homepage scoring 35 on phones to 506 KB and 94, with clearer navigation in English and Spanish.",
    live: { href: "https://www.scornik.com/", label: "Visit scornik.com" },
    before: { src: `${W}/scornik/before-mobile.jpg`, alt: "The old Scornik Gerstein homepage on a phone." },
    after: {
      desktop: { src: `${W}/scornik/after-desktop.jpg`, alt: "The new Scornik Gerstein homepage: the Thames and the Shard under the headline Your London Solicitors for Businesses, with Request a consultation and Call buttons." },
      mobile: { src: `${W}/scornik/after-mobile.jpg`, alt: "The new Scornik Gerstein homepage on a phone, with full-width consultation and call buttons." },
    },
    foundTitle: "What we found",
    found: [
      { title: "Slow on phones", body: "The homepage weighed 15.2 MB, most of it a background video and large photos. On a phone its main content took 10 seconds to appear." },
      { title: "Hard for Google to tell pages apart", body: "117 of 136 pages shared the same title, 129 had no description, and template pages from the original theme were still public." },
      { title: "A thin menu", body: "After the homepage, visitors saw three links: no practice areas, no team and no language switch." },
      { title: "The firm’s strength was hidden", body: "English and Spanish law, dual-qualified partners and offices in London and Sotogrande were not on the first screen." },
    ],
    process: [
      { title: "Audit", body: "We read all 136 pages in both languages, ran the same speed and accessibility tests on every key page, and listed what worked as well as what didn’t." },
      { title: "Concept", body: "Before any commitment, we designed a new homepage and two inner pages in the firm’s own words, people and photos, and measured them the same way as the old site." },
      { title: "Agree the scope", body: "We walked the firm through the old site and the concept side by side, and agreed what mattered most to them." },
      { title: "Build", body: "We built the full site on a modern framework with a content editor, so the firm’s team publishes articles in English and Spanish themselves." },
      { title: "Move the content", body: "Every page and article was moved across, with redirects from addresses that changed." },
      { title: "Launch and measure", body: "After launch we tested the live site again with the same method, so the before and after compare fairly." },
    ],
    changes: [
      { title: "Who they are, first", body: "The first screen says what the firm does and for whom, with a consultation button and a phone number." },
      { title: "Two languages, properly paired", body: "English and Spanish pages are linked to their translations, and the language switch is always in reach." },
      { title: "A menu that shows the firm", body: "Expertise, people, insights and contact are one click away from every page." },
    ],
    seo: {
      title: "Technical and on-page SEO",
      items: [
        { title: "Titles and descriptions", body: "Every page has a title and description. On the old site, 117 of 136 pages shared one title and 129 had no description." },
        { title: "Both languages, explained to Google", body: "Where a page has a translation, language tags (hreflang) connect the two, so a search in Spanish can lead to the Spanish page." },
        { title: "Structured data for a law firm", body: "The firm and its offices are marked up as a LegalService, each lawyer as a Person, and the practice areas, articles, FAQs and breadcrumbs in their own types." },
        { title: "Articles that lead to services", body: "Every article links to the practice areas it belongs to, so a reader can go from a question to the team that answers it." },
        { title: "A page for each office", body: "Holborn, Mayfair and Sotogrande each have their own page in English and Spanish, with address, phone number and matching structured data." },
        { title: "A clean index", body: "The sitemap lists live pages in both languages, and drafts and the editing area are kept out of search results." },
      ],
    },
    measures: {
      intro: "The homepage, tested with Google’s Lighthouse in the same way before and after: the median of three runs.",
      rows: [
        { label: "Speed score, phone", before: "35", after: "94" },
        { label: "Speed score, desktop", before: "55", after: "99" },
        { label: "Main content visible, phone", before: "10.0 s", after: "2.9 s" },
        { label: "Main content visible, desktop", before: "16.3 s", after: "0.5 s" },
        { label: "Page weight, phone", before: "15.2 MB", after: "506 KB" },
        { label: "Requests, phone", before: "97", after: "35" },
        { label: "Accessibility score", before: "87", after: "100" },
        { label: "SEO score", before: "89", after: "100" },
      ],
      note: "Old site measured on 6 October 2026, the live new site on 14 December 2026. Lighthouse is a lab test, so scores vary a little between runs.",
    },
    stack: ["Next.js", "Sanity CMS", "Tailwind CSS", "Vercel"],
  },
  {
    slug: "jax",
    name: "JAX Exports",
    kind: "concept",
    client: "Used car dealership, Jacksonville, Florida",
    title: "A car dealership homepage that puts the cars first",
    seoTitle: "JAX Exports car dealership homepage concept: case study",
    description:
      "A homepage redesign concept for a used car dealership in Jacksonville, Florida: real cars and prices on the first screen, search by make, model or budget, and a quick way to find a match.",
    after: {
      desktop: { src: `${W}/jax/after-desktop.jpg`, alt: "The JAX Exports concept: the headline Pre-owned, beautifully chosen over a Florida sunset, a search bar, and four cars from the lot in slanted panels with their prices." },
      mobile: { src: `${W}/jax/after-mobile.jpg`, alt: "The JAX Exports concept on a phone, with opening hours, search, quick links and the first cars from the lot." },
    },
    foundTitle: "What car buyers needed",
    found: [
      { title: "Cars, straight away", body: "On a phone, the first screen showed a photo, a banner and a search bar, but no car from the lot." },
      { title: "A page that stays still", body: "Content moved while the homepage loaded, which makes it easy to tap the wrong thing." },
      { title: "A quick way to narrow down", body: "With more than a hundred cars in stock, buyers needed to get from a budget to a short list in a few taps." },
      { title: "The dealership’s strengths", body: "Detailed photos of every car and warm customer reviews deserved a bigger part in the homepage." },
    ],
    process: [
      { title: "Study the business", body: "We read the dealership’s website and customer reviews, and looked at how nearby dealers present their cars." },
      { title: "Set the scene", body: "We gave the page a Florida evening: a low sun, palms and a deep blue sky, with the cars as the brightest thing on it." },
      { title: "Design with real stock", body: "Every car, price and review came from the dealership’s own website. Photos of cars for sale keep their true colours." },
      { title: "Build the homepage", body: "We built a working homepage whose search and filters lead to the dealership’s existing inventory pages." },
      { title: "Review and refine", body: "We audited our own design for usability, fixed what we found and tested it on phone and desktop screens." },
    ],
    changes: [
      { title: "The lot on the first screen", body: "Four real cars with their prices, each linked to its own page." },
      { title: "Search that helps", body: "Type a make, model or budget and matching cars appear as suggestions." },
      { title: "Find your match", body: "Choose a price range, body style and make, and see how many cars fit before leaving the page." },
      { title: "Easy to visit", body: "Opening status at the top, and Call, Directions and Inventory within reach on phones." },
    ],
    stack: ["HTML", "CSS", "JavaScript"],
  },
  {
    slug: "benedict",
    name: "Benedict Funeral Directors",
    kind: "concept",
    client: "Independent funeral directors, Bedfordshire",
    title: "A calm homepage for families who search on their phone, often in the first hours after a death",
    seoTitle: "Benedict Funeral Directors homepage concept: case study",
    description:
      "A homepage redesign concept for an independent funeral director in Bedfordshire: designed phone-first for families in the hours after a death, with one-tap calling, clear prices and a map of the towns they serve.",
    live: { href: "https://benedict-funeral.vercel.app/", label: "See the live concept" },
    after: {
      desktop: { src: `${W}/benedict/after-desktop.jpg`, alt: "The Benedict Funeral Directors concept in wine red: the headline Caring for your family, and the person you love, with Call us, day or night and Plan ahead buttons and the Google rating." },
      mobile: { src: `${W}/benedict/after-mobile.jpg`, alt: "The Benedict Funeral Directors concept on a phone." },
    },
    foundTitle: "What families needed",
    found: [
      { title: "A call, quickly", body: "On phones the numbers were plain text, not buttons. In the hours after a death, every extra step matters." },
      { title: "Reassurance", body: "Their 5.0 Google rating from 152 reviews didn’t appear on the homepage." },
      { title: "Clear next steps", body: "Families arriving at a hard moment needed a short, simple answer to “what do we do now?”" },
      { title: "Prices in plain sight", body: "Funeral directors must make their price list easy to find. It deserved a clear place on the homepage." },
    ],
    process: [
      { title: "Study the business", body: "We read their site, their reviews and the rules funeral directors follow, and used only facts they had published." },
      { title: "Design for the phone first", body: "The first screen says who they are, and a call button stays at the bottom of the screen as soon as visitors scroll." },
      { title: "Keep their colours", body: "Their red and gold have history for them, so we softened them for the screen, and offered calm green and copper as an alternative." },
      { title: "Map their towns", body: "We drew a real map of the 21 towns they serve, each linking to its existing page, so the Google rankings they have built are kept." },
      { title: "Test", body: "Large text, high contrast and automated checks against the WCAG 2.2 AA accessibility standard, on phones and desktops." },
      { title: "Pitch", body: "A live concept and a short PDF showing their homepage today next to the new one." },
    ],
    changes: [
      { title: "One tap to call, on every screen", body: "A “Call us” button is always within reach on phones, day or night." },
      { title: "When someone has died", body: "Three simple steps and both phone numbers, right on the homepage." },
      { title: "Trust on the first screen", body: "The Google rating sits under the headline." },
      { title: "Easy to read", body: "Large, high-contrast text for older visitors, and one photo and one clear sentence per service." },
    ],
    stack: ["Astro", "Tailwind CSS", "OpenStreetMap data", "Vercel"],
  },
  {
    slug: "naturaglow",
    name: "NATURAGLOW",
    kind: "concept",
    client: "Skincare and wellness clinic",
    title: "A warm, editorial landing page for a skincare clinic, built to book appointments",
    seoTitle: "NATURAGLOW skincare clinic website concept: case study",
    description:
      "A landing page concept for a skincare and wellness clinic: a warm editorial design that leads visitors to book, turned from a prototype into a fast, production-ready page.",
    live: { href: "https://beauty-blue-sigma.vercel.app/", label: "See the live concept" },
    after: {
      desktop: { src: `${W}/naturaglow/after-desktop.jpg`, alt: "The NATURAGLOW concept on a warm brown background: the headline Natural Beauty, Expert Care, Book your treatment and Explore services buttons, and an arched photo of a woman applying a serum." },
      mobile: { src: `${W}/naturaglow/after-mobile.jpg`, alt: "The NATURAGLOW concept on a phone." },
    },
    foundTitle: "The brief",
    found: [
      { title: "Premium, but natural", body: "Warm browns, sand and amber, an editorial serif and plenty of space, so it feels like a calm clinic, not a discount shop." },
      { title: "Every path leads to booking", body: "A booking button in the header and the hero, and again after each service." },
      { title: "Fast on a phone", body: "Most visitors arrive from social media on a phone. The page had to load quickly there." },
    ],
    process: [
      { title: "Direction", body: "We set the palette, type and layout: an arched hero photo, soft cards and an editorial rhythm." },
      { title: "Prototype", body: "A first version, quick to change, to agree the look and the order of the page." },
      { title: "Production build", body: "We replaced the prototype’s in-browser styling with compiled CSS, hosted the fonts ourselves and optimised the hero image." },
      { title: "Polish", body: "Motion that respects reduced-motion settings, checked on phones, tablets and desktops." },
    ],
    changes: [
      { title: "A clear first screen", body: "What the clinic offers, why to trust it, and a booking button, before any scrolling." },
      { title: "Services that sell themselves", body: "Each treatment with a photo, a short description and its own call to action." },
      { title: "Lightweight", body: "Compiled CSS and self-hosted fonts, so nothing waits on another company’s server." },
    ],
    stack: ["HTML", "Tailwind CSS", "JavaScript", "Vercel"],
  },
];

export const caseStudy = (slug: string) => CASE_STUDIES.find((c) => c.slug === slug);
