"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Phone } from "./Phone";
import type { Shot } from "@/data/case-studies";
import styles from "./case-film.module.css";

/*
 * The measured load times, replayed in real time: two phones start blank together and each homepage
 * appears when its main content did in the test. Before it is played (and without JavaScript) both
 * are simply shown with their times.
 */
export function LoadRace({ before, after, seconds }: { before: Shot; after: Shot; seconds: { before: number; after: number } }) {
  const [elapsed, setElapsed] = useState<number | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const start = () => {
    cancelAnimationFrame(frame.current);
    const from = performance.now();
    const tick = () => {
      const t = (performance.now() - from) / 1000;
      if (t >= seconds.before) return setElapsed(null);
      setElapsed(t);
      frame.current = requestAnimationFrame(tick);
    };
    setElapsed(0);
    frame.current = requestAnimationFrame(tick);
  };

  const lanes = [
    { name: "Old homepage", shot: before, at: seconds.before },
    { name: "New homepage", shot: after, at: seconds.after },
  ];
  return (
    <>
      <div>
        <h2 className={styles.heading}>Wait for it.</h2>
        <p className={styles.body}>This is how long each homepage took to show its main content on a phone. Play it and feel the difference.</p>
        <button type="button" onClick={start} disabled={elapsed !== null} className={styles.play}>
          {elapsed === null ? "Load both pages" : "Loading…"}
        </button>
      </div>
      <div className={styles.lanes}>
        {lanes.map(({ name, shot, at }) => {
          const shown = elapsed === null || elapsed >= at;
          return (
            <figure key={name} className={styles.lane}>
              <figcaption>
                <span>{name}</span>
                <strong>{(shown ? at : elapsed!).toFixed(1)} s</strong>
              </figcaption>
              <Phone bar="#ffffff" light={false} className={styles.racer}>
                <div className="absolute inset-0 bg-white" />
                <Image src={shot.src} alt={shot.alt} fill sizes="280px" className={shown ? "object-cover object-top" : "object-cover object-top opacity-0"} />
              </Phone>
            </figure>
          );
        })}
      </div>
    </>
  );
}
