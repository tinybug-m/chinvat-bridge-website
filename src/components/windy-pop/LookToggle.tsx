"use client";

/*
 * Windy Pup's look on the homepage: the hologram (looks.ts) by default, and a small button that swaps
 * it for the original and back, for trying ideas out. A swap rebuilds each dog's stage (WindyPopStage) in
 * the new look; nothing else on the page remounts. Not remembered: every load opens as the hologram.
 */
import { useState, type ReactNode } from "react";
import type { Look } from "./looks";
import { WindyPopSkin } from "./WindyPopStage";
import styles from "./look-toggle.module.css";

export const DEFAULT_LOOK: Look = "hologram";

export function LookToggle({ children }: { children: ReactNode }) {
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const other: Look = look === "hologram" ? "classic" : "hologram";
  return (
    <>
      <WindyPopSkin skin={look}>
        {children}
      </WindyPopSkin>
      <button
        type="button"
        className={styles.lookToggle}
        onClick={() => setLook(other)}
        aria-label={`Show Windy Pup's ${other === "classic" ? "original" : "hologram"} look`}
        data-look-toggle={look}
      >
        <span className={styles.lookDot} aria-hidden="true" />
        {other === "classic" ? "Original pup" : "Hologram pup"}
      </button>
    </>
  );
}
