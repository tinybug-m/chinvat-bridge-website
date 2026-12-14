/*
 * Google rich-result requirements for the schema.org types the audit recognises, from Google Search
 * Central's structured data documentation (read 6 December 2026). Two different questions, kept apart:
 *   validity     is it JSON, with a schema.org @context? (checks.ts)
 *   eligibility  does it carry what Google requires before it can show this rich result? (here)
 * Missing *required* properties make a type ineligible for its rich result; missing *recommended* ones
 * don't. Neither affects ranking, and eligibility never guarantees a rich result.
 * `required` lists alternatives: every entry must be present, and "a|b" means either will do.
 * Dotted paths look inside nested objects and arrays ("offers.price" passes when any offer has a price).
 * Pure, so tests run it directly.
 */

export interface RichResultRule {
  /** The rich result, as Google names it. */
  feature: string;
  required: string[];
  recommended: string[];
  source: string;
}

const DOCS = "https://developers.google.com/search/docs/appearance/structured-data";

const ARTICLE: RichResultRule = { feature: "Article", required: [], recommended: ["headline", "image", "datePublished", "author"], source: `${DOCS}/article` };
const SOFTWARE: RichResultRule = { feature: "Software app", required: ["name", "offers.price", "aggregateRating|review"], recommended: ["applicationCategory", "operatingSystem"], source: `${DOCS}/software-app` };

export const RICH_RESULTS: Record<string, RichResultRule> = {
  Article: ARTICLE,
  NewsArticle: ARTICLE,
  BlogPosting: ARTICLE,
  SoftwareApplication: SOFTWARE,
  WebApplication: SOFTWARE,
  MobileApplication: SOFTWARE,
  Product: { feature: "Product snippet", required: ["name", "offers|review|aggregateRating"], recommended: ["image", "description"], source: `${DOCS}/product-snippet` },
  BreadcrumbList: { feature: "Breadcrumb", required: ["itemListElement"], recommended: [], source: `${DOCS}/breadcrumb` },
  Organization: { feature: "Organization", required: [], recommended: ["name", "url", "logo"], source: `${DOCS}/organization` },
  LocalBusiness: { feature: "Local business", required: ["name", "address"], recommended: ["telephone", "url", "openingHoursSpecification"], source: `${DOCS}/local-business` },
  Event: { feature: "Event", required: ["name", "startDate", "location"], recommended: ["description", "endDate", "image", "offers"], source: `${DOCS}/event` },
  Recipe: { feature: "Recipe", required: ["name", "image"], recommended: ["author", "datePublished", "recipeIngredient", "recipeInstructions"], source: `${DOCS}/recipe` },
  JobPosting: { feature: "Job posting", required: ["title", "description", "datePosted", "hiringOrganization", "jobLocation|applicantLocationRequirements"], recommended: ["validThrough", "employmentType", "baseSalary"], source: `${DOCS}/job-posting` },
  VideoObject: { feature: "Video", required: ["name", "thumbnailUrl", "uploadDate"], recommended: ["description", "contentUrl|embedUrl", "duration"], source: `${DOCS}/video` },
  Review: { feature: "Review snippet", required: ["itemReviewed", "author", "reviewRating.ratingValue"], recommended: ["datePublished"], source: `${DOCS}/review-snippet` },
};

/**
 * Types Google no longer shows any rich result for, with when it stopped. The markup does no harm and
 * other services may still read it.
 */
export const RETIRED: Record<string, string> = {
  FAQPage: "FAQ rich results, since May 2026",
  HowTo: "How-to rich results, since September 2023",
  Course: "Course info rich results, since 2025 (course list carousels need three or more courses)",
  ClaimReview: "Fact check rich results, since 2025",
  SpecialAnnouncement: "Special announcements, since 2025",
  Quiz: "Practice problem rich results, since January 2026",
};

function present(value: unknown, path: string[]): boolean {
  if (Array.isArray(value)) return value.some((item) => present(item, path));
  if (path.length === 0) return value !== undefined && value !== null && value !== "";
  if (!value || typeof value !== "object") return false;
  return present((value as Record<string, unknown>)[path[0]], path.slice(1));
}

/** True when `node` has the property, a dotted path, or (with "a|b") either of them. */
export const hasProperty = (node: Record<string, unknown>, field: string) => field.split("|").some((f) => present(node, f.split(".")));

const label = (field: string) => field.replace(/\|/g, " or ");

/** What a node of `type` lacks: required (ineligible for the rich result) and recommended (fine to add). */
export function richResultGaps(type: string, node: Record<string, unknown>): { rule: RichResultRule; missingRequired: string[]; missingRecommended: string[] } | null {
  const rule = RICH_RESULTS[type];
  if (!rule) return null;
  return {
    rule,
    missingRequired: rule.required.filter((f) => !hasProperty(node, f)).map(label),
    missingRecommended: rule.recommended.filter((f) => !hasProperty(node, f)).map(label),
  };
}
