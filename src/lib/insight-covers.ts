/*
 * Cover images for Insights articles. The files are generated into public/images/insights/ by
 * `node scripts/insights/covers/render.mjs` (drawings in scripts/insights/covers/subjects.mjs); this
 * module only says which file an article uses and what it shows. Order: a cover drawn here (below),
 * else one the SEO automation drew when it submitted the article (served from the database by
 * app/images/insights/c/[file]), else the article's category's, so every article has an image. No imports, so the unit tests load it directly (tests/unit/insight-covers.test.mjs).
 *
 * Alt text describes what the picture shows, in plain words, for screen readers and image search.
 * Keep it true to the drawing and the article: no figures or claims either does not make.
 */

/** Bespoke covers, by article slug. */
const ARTICLE_ALT: Record<string, string> = {
  "software-project-rescue":
    "Illustration: a code repository window with a padlock and key and an owner tag, sketched on the left where the handover was lost and built solid on the right once control is back.",
  "google-not-indexing-pages":
    "Illustration: a stack of web pages, one tagged noindex, passing under a magnifying glass into a search index where most pages are ticked and one is crossed out.",
  "how-to-choose-an-ai-consultant":
    "Illustration: three AI consultant profiles with checklists, two sketched as candidates and one built in colour with every item ticked as the right fit.",
  "how-to-connect-business-systems":
    "Illustration: CRM and orders systems out of sync on the left, connected through agreed field owners to accounts and stock systems that stay in sync on the right.",
  "how-much-does-seo-cost-uk":
    "Illustration: a balance weighing the cost of SEO, a pile of pound coins, against its value, a rising bar chart.",
  "why-website-traffic-dropped":
    "Illustration: a website traffic chart with a sudden drop, a magnifying glass on the fall, and a recovering line with the checks that found the cause.",
  "software-maintenance-and-support":
    "Illustration: a launched software application kept looked after by a security shield, a response-time clock and regular updates.",
  "migrate-from-airtable":
    "Illustration: a spreadsheet-style base with coloured records moving into a Postgres database, with a parallel run before cutover.",
  "dpia-for-ai-tools":
    "Illustration: an AI tool handling people's personal data, screened with a DPIA checklist and an ICO shield.",
  "software-requirements-document":
    "Illustration: a software requirements brief with user stories and must-haves leading to three developer quotes that can be compared like for like.",
  "change-domain-name-without-losing-seo":
    "Illustration: pages on an old .co.uk domain each mapped by a 301 redirect to the matching page on a new domain.",
  "replace-spreadsheets-with-custom-software":
    "Illustration: a crowded business spreadsheet on the left becoming a custom software system with an orders screen on the right.",
  "where-the-name-chinvat-bridge-comes-from":
    "Illustration: a bridge spanning a gap between two banks, sketched in ink on one side and built in cobalt on the other: an honest look, then a way across.",
  "where-ai-can-save-your-business-time":
    "Illustration: documents handled by hand against the clock, passed through an AI step that gives time back.",
  "what-should-you-automate-first":
    "Illustration: a list of business processes narrowed to one, where tasks that are repeated, rule-based and move data between systems overlap: automate that first.",
  "why-your-website-isnt-bringing-you-customers":
    "Illustration: website visitors reaching a phone screen with a clear contact button, turning into enquiries, with a map pin for the Google Business Profile.",
  "when-should-a-business-build-custom-software":
    "Illustration: an off-the-shelf software box beside a signpost asking whether it fits, and custom-built blocks fitted to the business.",
};

/** Category label (as the backend sends it) → fallback cover key. */
const CATEGORY_KEY: Record<string, string> = {
  "AI & Workflows": "ai-workflows",
  "Process Automation": "process-automation",
  "SEO & Discovery": "seo-discovery",
  "Software Strategy": "software-strategy",
  "Our Name": "our-name",
};

const FALLBACK_ALT: Record<string, string> = {
  "ai-workflows": "Illustration: documents handled step by step by hand, passed through an AI step into a finished, checked workflow.",
  "process-automation": "Illustration: interlocking gears driving a conveyor of tasks, sketched by hand on the left and automated on the right.",
  "seo-discovery": "Illustration: a search results page, a magnifying glass over a rising line, and a map pin: a business that is hard to find becoming found.",
  "software-strategy": "Illustration: a blueprint on a grid on the left and the software built from it, a code window, on the right.",
  "our-name": ARTICLE_ALT["where-the-name-chinvat-bridge-comes-from"],
  default: "Illustration: a bridge between two banks, sketched in ink on one side and built in cobalt on the other, from current state to better systems.",
};

export const COVER_DIR = "/images/insights";
/** Covers the SEO automation drew: /images/insights/c/<slug>-<hash><variant>.<ext>, immutable. */
export const SERVER_COVER_DIR = "/images/insights/c";
/** A server cover's file name: slug, 16 hex digits of its content hash, variant, extension. */
export const SERVER_COVER_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)*)-([0-9a-f]{16})(-1200|-800|-og|-4x3|-1x1)?\.(webp|jpg)$/;
/** Every generated cover has these files; the numbers are the pixel sizes. */
export const COVER_WIDTHS = [800, 1200, 1600] as const;
export const COVER_SIZE = { width: 1600, height: 900 } as const;
export const COVER_OG_SIZE = { width: 1200, height: 630 } as const;

export interface Cover {
  /** File key under COVER_DIR: an article slug or `category-<key>`. */
  key: string;
  alt: string;
  /** True when the article has its own drawing rather than its category's. */
  bespoke: boolean;
  /** 1600 × 900 WebP: the page image, the image sitemap and the first structured-data image. */
  src: string;
  /** For <img srcset>: 800, 1200 and 1600 pixels wide. */
  srcSet: string;
  /** 1200 × 630 JPEG for Open Graph and X cards. */
  og: string;
  /** 16:9, 4:3 and 1:1, as Article structured data recommends. */
  structured: [string, string, string];
}

function build(key: string, alt: string, bespoke: boolean, dir = COVER_DIR): Cover {
  const base = `${dir}/${key}`;
  return {
    key,
    alt,
    bespoke,
    src: `${base}.webp`,
    srcSet: `${base}-800.webp 800w, ${base}-1200.webp 1200w, ${base}.webp 1600w`,
    og: `${base}-og.jpg`,
    structured: [`${base}.webp`, `${base}-4x3.webp`, `${base}-1x1.webp`],
  };
}

/**
 * The cover for an article: drawn here, else drawn by the SEO automation (`server`, from
 * getServerCovers()), else its category's, else the default.
 */
export function coverFor(article: { slug: string; category: string }, server?: { hash: string; alt: string }): Cover {
  const alt = ARTICLE_ALT[article.slug];
  if (alt) return build(article.slug, alt, true);
  if (server) return build(`${article.slug}-${server.hash}`, server.alt, true, SERVER_COVER_DIR);
  const key = CATEGORY_KEY[article.category] ?? "default";
  return build(`category-${key}`, FALLBACK_ALT[key], false);
}

/** Every file key the site may reference: the generator must have rendered each of these. */
export function allCoverKeys(): string[] {
  return [...Object.keys(ARTICLE_ALT), ...Object.keys(FALLBACK_ALT).map((k) => `category-${k}`)];
}
