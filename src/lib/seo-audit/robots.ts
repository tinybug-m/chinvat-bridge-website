/*
 * robots.txt as Google reads it (RFC 9309): groups by user agent, the most specific group wins, and
 * within it the longest matching rule decides, with Allow winning a tie. `*` matches anything and a
 * trailing `$` anchors the end. Pure, so tests run it directly.
 */

export interface RobotsGroup {
  agents: string[];
  rules: { allow: boolean; path: string }[];
  /** Crawl-delay in seconds. Google ignores it; our own checker doesn't (politeness.ts). */
  delay?: number;
}

export interface Robots {
  groups: RobotsGroup[];
  sitemaps: string[];
}

export function parseRobots(text: string): Robots {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    const field = match[1].toLowerCase();
    const value = match[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (field === "allow" || field === "disallow") {
      lastWasAgent = false;
      // An empty Disallow allows everything: no rule.
      if (current && value) current.rules.push({ allow: field === "allow", path: value });
    } else if (field === "crawl-delay") {
      lastWasAgent = false;
      const seconds = Number(value);
      if (current && value && Number.isFinite(seconds) && seconds > 0) current.delay = seconds;
    } else if (field === "sitemap") {
      if (value) sitemaps.push(value);
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
}

function ruleMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${regex}${anchored ? "$" : ""}`).test(path);
}

/**
 * The rules that apply to `agent` (e.g. "googlebot-news"): the groups naming the most specific match
 * (a "Googlebot-News" group beats a "Googlebot" group, and only one of them applies), else the `*` groups.
 * Groups naming the same agent are combined, as Google does.
 */
function groupsFor(robots: Robots, agent: string): RobotsGroup[] {
  const match = (g: RobotsGroup) => Math.max(0, ...g.agents.filter((a) => a !== "*" && agent.startsWith(a)).map((a) => a.length));
  const best = Math.max(0, ...robots.groups.map(match));
  return best > 0 ? robots.groups.filter((g) => match(g) === best) : robots.groups.filter((g) => g.agents.includes("*"));
}

const rulesFor = (robots: Robots, agent: string) => groupsFor(robots, agent).flatMap((g) => g.rules);

/** The longest Crawl-delay asked of `agent`, in seconds; 0 when none is. */
export const crawlDelay = (robots: Robots, agent: string) => Math.max(0, ...groupsFor(robots, agent.toLowerCase()).map((g) => g.delay ?? 0));

/** True when some group names `agent` or a shorter token it starts with (not counting `*`). */
export function namesAgent(robots: Robots, agent: string): boolean {
  return robots.groups.some((g) => g.agents.some((a) => a !== "*" && agent.startsWith(a)));
}

/** Whether `agent` may crawl `pathWithQuery`, with the rule that decided (null when none matched). */
export function isAllowed(robots: Robots, agent: string, pathWithQuery: string): { allowed: boolean; rule: string | null } {
  let best: { allow: boolean; path: string } | null = null;
  for (const rule of rulesFor(robots, agent.toLowerCase())) {
    if (!ruleMatches(rule.path, pathWithQuery)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow && !best.allow)) best = rule;
  }
  if (!best) return { allowed: true, rule: null };
  return { allowed: best.allow, rule: `${best.allow ? "Allow" : "Disallow"}: ${best.path}` };
}

/** True when robots.txt blocks the whole site for `agent` (Disallow: / with nothing allowing the root). */
export function blocksEverything(robots: Robots, agent: string): boolean {
  return !isAllowed(robots, agent, "/").allowed;
}
