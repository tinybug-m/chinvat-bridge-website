import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./phone.module.css";

/*
 * A phone in a real one's proportions (71.6 x 147.6 mm, thin even bezel, camera island, side buttons,
 * status bar). All sizes are in cqw of its own width, so it is the same phone at any size. The caller
 * gives the width or the height; the page inside gets 390 x 780.
 */
export function Phone({ children, bar, light, className, ...rest }: { children: ReactNode; /** The status bar's ground: the site's own header colour. */ bar: string; /** Light status icons, for a dark bar. */ light: boolean; className?: string }) {
  return (
    <div className={cn(styles.phone, className)} {...rest}>
      <div className={styles.body}>
        <i aria-hidden className={styles.action} />
        <i aria-hidden className={styles.up} />
        <i aria-hidden className={styles.down} />
        <i aria-hidden className={styles.power} />
        <div className={styles.frame}>
          <div className={styles.display}>
            <div aria-hidden className={styles.status} style={{ background: bar, color: light ? "#fff" : "#000" }}>
              <span>9:41</span>
              <svg viewBox="0 0 66 12" fill="currentColor">
                <rect x="0" y="8" width="3" height="4" rx="0.8" />
                <rect x="4.6" y="5.6" width="3" height="6.4" rx="0.8" />
                <rect x="9.2" y="3" width="3" height="9" rx="0.8" />
                <rect x="13.8" y="0.4" width="3" height="11.6" rx="0.8" />
                <path d="M29 2.4c2.3 0 4.4.9 6 2.4l1.1-1.2A10.4 10.4 0 0 0 29 .8c-2.7 0-5.200 1-7.100 2.800L23 4.800a8.700 8.700 0 0 1 6-2.400Zm0 3.700c1.300 0 2.500.5 3.400 1.300l1.200-1.200A6.700 6.700 0 0 0 29 4.400c-1.800 0-3.400.7-4.600 1.800l1.200 1.200A5 5 0 0 1 29 6.100Zm2 2.700A3 3 0 0 0 29 8a3 3 0 0 0-2 .8l2 2.200 2-2.200Z" />
                <rect x="42.500" y="0.700" width="20" height="10.600" rx="3" fill="none" stroke="currentColor" opacity="0.4" />
                <rect x="44" y="2.200" width="17" height="7.600" rx="1.700" />
                <path d="M63.800 4v4c.8-.3 1.400-1.100 1.400-2s-.6-1.700-1.400-2Z" opacity="0.45" />
              </svg>
            </div>
            <div className={styles.page}>{children}</div>
            <i aria-hidden className={styles.island} />
          </div>
        </div>
      </div>
    </div>
  );
}
