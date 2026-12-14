"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/*
 * Google Analytics 4, with the page views sent from here rather than by gtag's own history tracking
 * (switched off in the stream's enhanced measurement), so that:
 * - no query string reaches Google except campaign tags: /subscribe/success carries the Stripe
 *   session_id that /auth/checkout-login signs in with, and admin searches can hold emails;
 * - the signed-in areas (/dashboard, /admin) send nothing at all.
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
 * an email or anything a visitor typed: GA keeps it. Harmless where GA is absent (dev, private pages).
 */
export function track(name: string, params: Record<string, string | number | boolean> = {}): void {
  if (typeof window === "undefined") return;
  gtag("event", name, params);
}

let configured = false;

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
      gtag("config", id, { send_page_view: false });
    }
    gtag("event", "page_view", { page_location: pageLocation, page_title: document.title });
  }, [pathname, id]);

  return <Script id="ga-gtag" src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive" />;
}
