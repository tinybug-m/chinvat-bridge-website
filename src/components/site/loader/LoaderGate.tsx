"use client";

import { useEffect } from "react";
import { releaseApp } from "./ready";

/**
 * The last thing in <body>: its effect runs after every other component's in the hydration commit, so
 * by then every `holdLoader()` made during hydration is in. Two frames later the page has painted
 * hydrated, and the loader stops waiting for "app".
 */
export function LoaderGate() {
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => (second = requestAnimationFrame(releaseApp)));
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);
  return null;
}
