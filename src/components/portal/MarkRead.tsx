"use client";

import { useEffect, useRef } from "react";

/**
 * Runs a "mark as read" Server Action once, after the page has been shown, when there is something
 * unread. Rendering never writes; opening the page in a browser does.
 */
export function MarkRead({ action, when }: { action: () => Promise<void>; when: boolean }) {
  const done = useRef(false);
  useEffect(() => {
    if (!when || done.current) return;
    done.current = true;
    void action();
  }, [action, when]);
  return null;
}
