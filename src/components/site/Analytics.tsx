"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { whenLoadedAndIdle } from "@/lib/after-load";

/*
 * Google Analytics 4, with the page views sent from here rather than by gtag's own history tracking
 * (switched off in the stream's enhanced measurement), so that:
 * - no query string reaches Google except campaign tags: /subscribe/success carries the Stripe
 *   session_id that /auth/checkout-login signs in with, and admin searches can hold emails;
 * - the signed-in areas (/dashboard, /admin) send nothing at all.
 * Not rendered for a visitor who turned it off (AnalyticsSwitch.tsx). Counting only: the advertising
 * features stay off, which is what lets it run without asking first (lib/analytics-choice.ts).
 */

const PRIVATE_PREFIXES = ["/admin", "/dashboard"];
const KEPT_PARAM = /^(utm_[a-z_]+|gclid|gbraid|wbraid)$/;

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

function isPrivate(pathname: string): boolean {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** The current URL with every query parameter but campaign tags removed, and no fragment. */
export function cleanLocation(href: string): string {
  const url = new URL(href);
  const kept = new URLSearchParams();
  url.searchParams.forEach((value, key) => {
    if (KEPT_PARAM.test(key)) kept.append(key, value);
  });
  const query = kept.toString();
  return `${url.origin}${url.pathname}${query ? `?${query}` : ""}`;
}

// gtag reads the Arguments object itself, not an array, from the data layer.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function gtag(..._args: unknown[]): void {
  window.dataLayer = window.dataLayer ?? [];
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments);
}

/**
 * A GA4 event, for the few actions worth counting (the SEO audit funnel). Never pass an address,
 * an email or anything a visitor typed: GA keeps it. Does nothing where GA is absent (turned off, dev, private pages).
 */
export function track(name: string, params: Record<string, string | number | boolean> = {}): void {
  if (typeof window === "undefined" || !configured) return;
  gtag("event", name, params);
}

let configured = false;

/** How long after the page has loaded the tag is fetched when the visitor does nothing. */
const TAG_DELAY_MS = 3000;
const INTERACTIONS = ["pointerdown", "keydown", "scroll", "touchstart"] as const;

/**
 * Fetches gtag.js (about 180 KB) last: at the first interaction, or TAG_DELAY_MS after the page has loaded.
 * Hits made before it arrives wait in the data layer, so none is lost unless the page is left first.
 */
function loadTag(id: string): () => void {
  const abort = new AbortController();
  const { signal } = abort;
  let timer = 0;
  const load = () => {
    abort.abort();
    clearTimeout(timer);
    if (document.getElementById("ga-gtag")) return;
    const script = document.createElement("script");
    script.id = "ga-gtag";
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
    document.head.append(script);
  };
  for (const type of INTERACTIONS) window.addEventListener(type, load, { passive: true, signal });
  void whenLoadedAndIdle(signal).then(() => {
    if (!signal.aborted) timer = window.setTimeout(load, TAG_DELAY_MS);
  });
  return () => {
    abort.abort();
    clearTimeout(timer);
  };
}

export function Analytics({ id }: { id: string }) {
  const pathname = usePathname();

  useEffect(() => {
    const off = isPrivate(pathname);
    // gtag's documented opt-out flag: while it is true the tag sends nothing, events included.
    (window as unknown as Record<string, unknown>)[`ga-disable-${id}`] = off;
    if (off) return;

    const pageLocation = cleanLocation(window.location.href);
    // Set, not passed to config: config values would outrank later sets, pinning every event to the
    // first page. Scrolls and outbound clicks report this location too.
    gtag("set", { page_location: pageLocation });
    if (!configured) {
      configured = true;
      gtag("js", new Date());
      gtag("config", id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
    }
    gtag("event", "page_view", { page_location: pageLocation, page_title: document.title });
  }, [pathname, id]);

  useEffect(() => loadTag(id), [id]);

  return null;
}
