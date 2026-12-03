/**
 * Lets a component keep the page loader (loader-runtime.ts) up until something it loads is ready:
 *
 *   useEffect(() => {
 *     const release = holdLoader("wire");
 *     load().finally(release);
 *     return release;
 *   }, []);
 *
 * Hold in an effect, during hydration, so the hold is in before LoaderGate reports the app hydrated.
 * A no-op when the loader is not showing (later navigation, automated browsers) or has already gone.
 */
interface LoaderApi {
  hold(key: string): void;
  done(key: string): void;
}

declare global {
  interface Window {
    __cbLoader?: LoaderApi;
  }
}

let next = 0;

export function holdLoader(name: string): () => void {
  const api = typeof window === "undefined" ? undefined : window.__cbLoader;
  if (!api) return () => {};
  const key = `${name}-${++next}`;
  api.hold(key);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    // Read again: the loader may have finished and swapped in its no-op since.
    window.__cbLoader?.done(key);
  };
}

/** Reports that React has hydrated the page; LoaderGate calls it once. */
export function releaseApp() {
  window.__cbLoader?.done("app");
}
