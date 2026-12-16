"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Phone } from "./Phone";
import type { Shot } from "@/data/case-studies";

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
    <div className="grid items-center gap-y-12 lg:grid-cols-12 lg:gap-x-6">
      <div className="lg:col-span-5">
        <h2 className="font-display text-title font-medium text-balance">Wait for it.</h2>
        <p className="mt-5 max-w-measure text-lede text-pretty">
          This is how long each homepage took to show its main content on a phone. Play it and feel the difference.
        </p>
        <button type="button" onClick={start} disabled={elapsed !== null} className="mt-8 cursor-pointer rounded-full bg-(--fill) px-7 py-3.5 text-body font-medium text-(--on-fill) transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-50">
          {elapsed === null ? "Load both pages" : "Loading…"}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-5 sm:gap-10 lg:col-span-6 lg:col-start-7">
        {lanes.map(({ name, shot, at }) => {
          const shown = elapsed === null || elapsed >= at;
          return (
            <figure key={name}>
              <Phone bar="#ffffff" light={false} className="relative w-full">
                <div className="absolute inset-0 bg-white" />
                <Image src={shot.src} alt={shot.alt} fill sizes="(min-width: 1024px) 300px, 44vw" className={shown ? "object-cover object-top" : "object-cover object-top opacity-0"} />
              </Phone>
              <figcaption className="mt-5">
                <span className="block font-display text-title leading-none font-medium tabular-nums">{(shown ? at : elapsed!).toFixed(1)} s</span>
                <span className="mt-2 block text-small opacity-80">{name}</span>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </div>
  );
}
