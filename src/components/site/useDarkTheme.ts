"use client";

import { useSyncExternalStore } from "react";
import { THEME_EVENT } from "./theme";

const isDark = () => document.documentElement.dataset.theme === "dark";
const onThemeChange = (change: () => void) => {
  window.addEventListener(THEME_EVENT, change);
  return () => window.removeEventListener(THEME_EVENT, change);
};

/** Whether the dark theme is on, for what CSS cannot reach (a 3D stage's inputs). False on the server. */
export function useDarkTheme(): boolean {
  return useSyncExternalStore(onThemeChange, isDark, () => false);
}
