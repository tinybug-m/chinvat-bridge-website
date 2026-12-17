"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** Before the paper starts to show, matching loader.css: a move quicker than this never shows it. */
const DELAY_MS = 120;
/** Once it has started to show, it stays until this long after the click, so it never flashes. */
const MIN_MS = 500;
/** It goes after this whatever happens. */
const MAX_MS = 10_000;
/** Length of the fade out, matching loader.css. */
const OUT_MS = 280;

/** The client portal and admin keep their own shell while they load. */
const NO_LOADER = /^\/(admin|dashboard)(\/|$)/;

/**
 * The loader for moves between pages. Inner pages are not prefetched (nav.ts), so after a click the old
 * page would stand still until the next one arrives. This marks <html data-moving>, which lays SiteLoader's
 * paper and bridge mark under the header, and lifts it when the new page is in.
 *
 * Its own attribute, not data-loading: the homepage's dog takes that one as the opening loader (DuoDog).
 * Like the opening loader, automated browsers see it only when they arrive with ?loader.
 */
export function MoveLoader() {
  const pathname = usePathname();
  const shown = useRef(pathname);
  const arrive = useRef<() => void>(undefined);

  useEffect(() => {
    if (navigator.webdriver && !new URLSearchParams(location.search).has("loader")) return;
    const root = document.documentElement;
    let started = 0;
    let timer = 0;

    const clear = () => {
      clearTimeout(timer);
      started = 0;
      root.removeAttribute("data-moving");
    };
    const leave = () => {
      root.setAttribute("data-moving", "out");
      timer = window.setTimeout(clear, OUT_MS);
    };
    const start = (path: string) => {
      if (path === shown.current || NO_LOADER.test(path)) return;
      clearTimeout(timer);
      started = performance.now();
      root.setAttribute("data-moving", "");
      timer = window.setTimeout(clear, MAX_MS);
    };
    arrive.current = () => {
      if (!started) return;
      clearTimeout(timer);
      const elapsed = performance.now() - started;
      if (elapsed < DELAY_MS) clear();
      else timer = window.setTimeout(leave, Math.max(50, MIN_MS - elapsed));
    };

    // On window, so after React's own handlers: a prevented click on a link is one next/link has taken.
    // The browser's own navigations (new tab, other sites, full loads) are not prevented, and not ours.
    const onClick = (event: MouseEvent) => {
      if (!event.defaultPrevented || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (link && link.origin === location.origin) start(link.pathname);
    };
    const onPopState = () => start(location.pathname);

    window.addEventListener("click", onClick);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("popstate", onPopState);
      arrive.current = undefined;
      clear();
    };
  }, []);

  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    arrive.current?.();
  }, [pathname]);

  return null;
}
