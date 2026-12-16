"use client";

import { toggleTheme } from "./theme";

/**
 * Light or dark (theme.ts): a small pill at the page's top right, just under the header; it scrolls away with the
 * page. It names the theme it switches to; CSS picks the word and icon, so the server's HTML is right in both.
 */
export function ThemeToggle() {
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Switch between light and dark theme"
      className="group/theme absolute top-18 right-gutter z-[5] inline-flex min-h-11 touch-manipulation items-center lg:top-20"
    >
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-paper px-3 py-1 text-small text-ink-soft transition-colors duration-200 group-hover/theme:border-ink group-hover/theme:text-ink motion-reduce:transition-none">
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="size-4">
          <path className="dark:hidden" d="M16.5 11.9A7 7 0 0 1 8.1 3.5a7 7 0 1 0 8.4 8.4Z" />
          <g className="hidden dark:block">
            <circle cx="10" cy="10" r="3.25" />
            <path d="M10 2v1.75M10 16.25V18M2 10h1.75M16.25 10H18M4.35 4.35l1.2 1.2M14.45 14.45l1.2 1.2M4.35 15.65l1.2-1.2M14.45 5.55l1.2-1.2" />
          </g>
        </svg>
        <span className="dark:hidden">Dark</span>
        <span className="hidden dark:inline">Light</span>
      </span>
    </button>
  );
}
