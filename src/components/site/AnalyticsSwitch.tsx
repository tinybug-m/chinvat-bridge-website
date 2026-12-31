"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/system/Button";
import { analyticsCookies, analyticsOff, onAnalyticsChange, setAnalyticsOff } from "@/lib/analytics-choice";
import { Analytics } from "./Analytics";

/** Null on the server and until the page has hydrated: nothing runs before the choice is read. */
const useAnalyticsOff = () => useSyncExternalStore<boolean | null>(onAnalyticsChange, analyticsOff, () => null);

/** Google Analytics, unless the visitor has turned it off. */
export function AnalyticsUnlessOff({ id }: { id: string }) {
  const off = useAnalyticsOff();

  useEffect(() => {
    if (!off) return;
    // Stops a tag that is already running, and removes its cookies, which sit on the site's own domain.
    (window as unknown as Record<string, unknown>)[`ga-disable-${id}`] = true;
    const domain = location.hostname.replace(/^www\./, "");
    for (const name of analyticsCookies(document.cookie)) {
      for (const scope of ["", `; domain=${domain}`, `; domain=.${domain}`]) document.cookie = `${name}=; path=/; max-age=0${scope}`;
    }
  }, [off, id]);

  return off === false ? <Analytics id={id} /> : null;
}

/** On the privacy page: whether Google Analytics runs for this visitor, and the switch. */
export function AnalyticsSwitch() {
  const off = useAnalyticsOff();
  const [failed, setFailed] = useState(false);
  return (
    <section aria-labelledby="analytics-switch">
      <h2 id="analytics-switch">Turn Google Analytics off</h2>
      <p role="status">{failed ? "Your browser doesn’t let us keep this choice. Blocking cookies for this site also stops it." : off ? "Google Analytics is off for you on this browser." : "Google Analytics is on."}</p>
      <Button type="button" variant="secondary" onClick={() => setFailed(!setAnalyticsOff(!off))}>
        {off ? "Turn it on" : "Turn it off"}
      </Button>
    </section>
  );
}
