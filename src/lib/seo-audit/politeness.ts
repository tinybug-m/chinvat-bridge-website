import { crawlDelay, isAllowed, type Robots } from "./robots";

/*
 * What our own checker may request, decided before each request of an audit (fetch.ts asks). It obeys
 * robots.txt on every site it touches, the audited one and the ones it links to: rules for our name,
 * else the `*` rules; waits out Crawl-delay between sampled requests; and leaves a site alone once it
 * answers 429. The public page about the checker (/tools/seo-audit/bot) promises exactly this.
 */

/** The name robots.txt rules use for us; the product token of USER_AGENT (fetch.ts). */
export const BOT_TOKEN = "ChinvatBridgeSEOAudit";

/**
 * robots: robots.txt itself, always allowed. page: what the visitor asked about, and the few site-wide
 * checks. sample: the extra links, images and pages, the first thing to give up.
 */
export type Purpose = "robots" | "page" | "sample";
export type Refusal = "disallowed" | "unread" | "busy";

/** A site's robots.txt: its rules; null when it has none; "unread" when it failed, so nobody knows. */
export type RobotsAnswer = Robots | null | "unread";

export class Politeness {
  private readonly readRobots: (origin: string) => Promise<RobotsAnswer>;
  private readonly robots = new Map<string, Promise<RobotsAnswer>>();
  private readonly nextSlot = new Map<string, number>();
  private readonly busy = new Set<string>();
  /** performance.now() after which no sampled request may start. */
  sampleUntil = Infinity;

  constructor(readRobots: (origin: string) => Promise<RobotsAnswer>) {
    this.readRobots = readRobots;
  }

  /** Null when the request may go ahead (after waiting its turn), else why it may not. */
  async refusal(url: URL, purpose: Purpose): Promise<Refusal | null> {
    if (purpose === "robots") return null;
    if (this.busy.has(url.host)) return "busy";
    let reading = this.robots.get(url.origin);
    if (!reading) this.robots.set(url.origin, (reading = this.readRobots(url.origin)));
    const robots = await reading;
    if (robots === "unread") return purpose === "sample" ? "unread" : null;
    if (robots === null) return null;
    if (!isAllowed(robots, BOT_TOKEN, url.pathname + url.search).allowed) return "disallowed";
    const delay = crawlDelay(robots, BOT_TOKEN) * 1000;
    if (delay > 0 && purpose === "sample") {
      const now = performance.now();
      const slot = Math.max(now, this.nextSlot.get(url.host) ?? now + delay);
      if (slot > this.sampleUntil) return "busy";
      this.nextSlot.set(url.host, slot + delay);
      if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
    }
    return this.busy.has(url.host) ? "busy" : null;
  }

  answered(url: URL, status: number): void {
    if (status === 429) this.busy.add(url.host);
  }
}
