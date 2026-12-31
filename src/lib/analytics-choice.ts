/*
 * Whether the visitor has turned Google Analytics off, kept on their device. UK PECR lets a site count
 * its visitors without asking first (Schedule A1, statistical purposes) when that is all the data is
 * for, visitors are told, and turning it off is simple: /privacy tells them and has the switch.
 */
const KEY = "analytics";
const CHANGED = "analytics-changed";

export function analyticsOff(): boolean {
  try {
    return localStorage.getItem(KEY) === "off";
  } catch {
    return false;
  }
}

/** False when the browser refuses to keep the choice, so the visitor can be told. */
export function setAnalyticsOff(off: boolean): boolean {
  try {
    if (off) localStorage.setItem(KEY, "off");
    else localStorage.removeItem(KEY);
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGED));
  return true;
}

/** Calls back when the choice changes, in this tab or another. */
export function onAnalyticsChange(callback: () => void): () => void {
  const stored = (event: StorageEvent) => event.key === KEY && callback();
  window.addEventListener(CHANGED, callback);
  window.addEventListener("storage", stored);
  return () => {
    window.removeEventListener(CHANGED, callback);
    window.removeEventListener("storage", stored);
  };
}

/** The Google Analytics cookies in a cookie header, for removal. */
export function analyticsCookies(cookie: string): string[] {
  return cookie
    .split(";")
    .map((part) => part.split("=")[0].trim())
    .filter((name) => /^_ga(_|$)/.test(name));
}
