import { isAllowed, namesAgent, type Robots } from "./robots";
import type { CrawlerAccess } from "./types";

/*
 * The search engines' and AI assistants' crawlers the audit reports on, from each provider's own
 * documentation (read 6 December 2026; the methodology page links each source). Three kinds, because
 * blocking one says nothing about the others:
 *   search    finds pages to show and cite in that service's answers;
 *   user      fetches a page because a person asked about it, and may not consult robots.txt;
 *   training  collects text to train models, and blocking it does not remove a site from search.
 * Only robots.txt is read here. Whether a crawler is actually let through (firewalls verify crawlers by
 * their IP addresses) can only be seen by the crawler itself, and the report says so.
 * Pure, so tests run it directly.
 */

export interface Crawler {
  token: string;
  provider: string;
  role: CrawlerAccess["role"];
  purpose: string;
  note?: string;
  source: string;
}

export const CRAWLERS: Crawler[] = [
  {
    token: "Googlebot",
    provider: "Google",
    role: "search",
    purpose: "Google Search, including AI Overviews and AI Mode",
    source: "https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers",
  },
  { token: "Bingbot", provider: "Microsoft", role: "search", purpose: "Bing search", source: "https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0" },
  {
    token: "OAI-SearchBot",
    provider: "OpenAI",
    role: "search",
    purpose: "Finding pages to show and cite in ChatGPT search",
    source: "https://developers.openai.com/api/docs/bots",
  },
  {
    token: "Claude-SearchBot",
    provider: "Anthropic",
    role: "search",
    purpose: "Indexing pages for Claude's search results",
    source: "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler",
  },
  { token: "PerplexityBot", provider: "Perplexity", role: "search", purpose: "Finding pages to show and link in Perplexity's answers", source: "https://docs.perplexity.ai/guides/bots" },
  {
    token: "Applebot",
    provider: "Apple",
    role: "search",
    purpose: "Search in Siri, Spotlight and Safari",
    note: "When robots.txt names Googlebot but not Applebot, Applebot follows the Googlebot rules.",
    source: "https://support.apple.com/en-us/119829",
  },
  {
    token: "ChatGPT-User",
    provider: "OpenAI",
    role: "user",
    purpose: "Opening a page when someone asks ChatGPT about it",
    note: "OpenAI says robots.txt rules may not apply to fetches a user asked for.",
    source: "https://developers.openai.com/api/docs/bots",
  },
  {
    token: "Claude-User",
    provider: "Anthropic",
    role: "user",
    purpose: "Opening a page when someone asks Claude about it",
    source: "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler",
  },
  {
    token: "Perplexity-User",
    provider: "Perplexity",
    role: "user",
    purpose: "Opening a page when someone asks Perplexity about it",
    note: "Perplexity says this fetcher generally ignores robots.txt, because a person asked for the page.",
    source: "https://docs.perplexity.ai/guides/bots",
  },
  { token: "GPTBot", provider: "OpenAI", role: "training", purpose: "Training OpenAI's models", source: "https://developers.openai.com/api/docs/bots" },
  {
    token: "ClaudeBot",
    provider: "Anthropic",
    role: "training",
    purpose: "Training Anthropic's models",
    source: "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler",
  },
  {
    token: "Google-Extended",
    provider: "Google",
    role: "training",
    purpose: "Training Gemini and grounding Google AI products outside Search",
    note: "A control token, not a crawler. Google says it doesn't affect Google Search, AI Overviews or AI Mode.",
    source: "https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers",
  },
  {
    token: "Applebot-Extended",
    provider: "Apple",
    role: "training",
    purpose: "Training Apple's models",
    note: "A control token, not a crawler. Blocking it keeps a site in Apple's search results.",
    source: "https://support.apple.com/en-us/119829",
  },
];

/**
 * What robots.txt says to each crawler about `pathWithQuery`. `robots` is null with `state` "none" when
 * the site has no robots.txt (everything is allowed) and "unknown" when it couldn't be read.
 */
export function crawlerAccess(robots: Robots | null, state: "read" | "none" | "unknown", pathWithQuery: string): CrawlerAccess[] {
  return CRAWLERS.map(({ token, provider, role, purpose, note }) => {
    const base = { token, provider, role, purpose, ...(note ? { note } : {}) };
    if (state !== "read" || !robots) return { ...base, robots: state === "none" ? "none" : "unknown", rule: null };
    // Apple: without an Applebot group, Applebot follows the Googlebot rules.
    const agent = token === "Applebot" && !namesAgent(robots, "applebot") && namesAgent(robots, "googlebot") ? "googlebot" : token.toLowerCase();
    const verdict = isAllowed(robots, agent, pathWithQuery);
    return { ...base, robots: verdict.allowed ? "allowed" : "blocked", rule: verdict.rule };
  });
}
