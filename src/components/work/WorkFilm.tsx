"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CaseStudy } from "@/data/case-studies";
import { whenLoadedAndIdle } from "@/lib/after-load";
import { cn } from "@/lib/utils";
import { Phone } from "./Phone";
import { PROJECT_LOOKS, groundOf, shortName, statusOf } from "./looks";
import { FIRST_FRAMES } from "./stills";
import styles from "./film.module.css";

/*
 * One full screen per project, lit in the project's own colour, with real footage of its site in use
 * on a large angled screen and a phone in front. Scenes are sticky, so each one slides over the last.
 */

/** Data saver, where the browser reports it (Chrome and Android). */
const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** What a film may do: play when on screen, download ahead of its turn, or wait. */
export type FootageMode = "play" | "load" | "wait";

/*
 * One device's picture. Its first frame is there from the start and the film plays over it. Footage is
 * fetched only once the page itself has finished loading, half a screen before it comes into view (or
 * when the reel says it is next): AV1 where the browser plays it, H.264 elsewhere, and a smaller file
 * on phones (scripts/work/encode-film.sh makes all four). Where it won't run (reduced motion, data
 * saver, a phone in low power mode) the finished page is shown instead; only then is that image fetched.
 */
function Footage({ slug, kind, alt, sizes, eager, mode, onReady }: { slug: string; kind: "desktop" | "mobile"; alt: string; sizes: string; eager?: boolean; mode: FootageMode; onReady?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState(false);
  const file = `/work/film/${slug}-${kind}`;

  useEffect(() => {
    const video = ref.current;
    if (!video || mode === "wait" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || savesData()) return;
        video.preload = "auto";
        near.disconnect();
      },
      { rootMargin: "50% 0px" },
    );
    const onScreen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return video.pause();
        if (savesData()) return setStill(true);
        video.play().then(
          () => setStill(false),
          // Pausing a film that is still loading also rejects; only a refusal leaves the still up.
          (error: DOMException) => error.name !== "AbortError" && setStill(true),
        );
      },
      { threshold: 0.2 },
    );
    const abort = new AbortController();
    void whenLoadedAndIdle(abort.signal).then(() => {
      if (abort.signal.aborted) return;
      near.observe(video);
      if (mode === "play") onScreen.observe(video);
    });
    return () => {
      abort.abort();
      near.disconnect();
      onScreen.disconnect();
      // Its turn is over: back to the first frame for the next one.
      if (mode === "play") {
        video.pause();
        if (video.currentTime > 0) video.currentTime = 0;
      }
    };
  }, [mode]);

  return (
    <>
      <Image src={FIRST_FRAMES[slug][kind]} alt={alt} fill sizes={sizes} placeholder="blur" loading={eager ? "eager" : undefined} className={cn(styles.still, "motion-reduce:hidden")} />
      <Image src={`${file}.jpg`} alt={still ? "" : alt} fill sizes={sizes} className={cn(styles.still, !still && "motion-safe:hidden")} />
      <video
        ref={ref}
        muted
        loop
        playsInline
        preload="none"
        aria-hidden
        tabIndex={-1}
        onLoadedData={(e) => e.currentTarget.setAttribute("data-ready", "")}
        onCanPlayThrough={onReady}
        className={cn(styles.video, still && "hidden")}
      >
        <source media="(max-width: 1023px)" src={`${file}-small.av1.mp4`} type={AV1} />
        <source media="(max-width: 1023px)" src={`${file}-small.mp4`} type="video/mp4" />
        <source src={`${file}.av1.mp4`} type={AV1} />
        <source src={`${file}.mp4`} type="video/mp4" />
      </video>
    </>
  );
}

const AV1 = 'video/mp4; codecs="av01.0.08M.08"';

/** `onReady` fires once the large screen's film can play to its end without stopping. */
export function Devices({ study, eager, mode = "play", onReady }: { study: CaseStudy; eager?: boolean; mode?: FootageMode; onReady?: () => void }) {
  return (
    <div className={styles.set}>
      <div className={styles.screen} data-screen>
        <Footage slug={study.slug} kind="desktop" alt={study.after.desktop.alt} sizes="(min-width: 1024px) 100vw, 150vw" eager={eager} mode={mode} onReady={onReady} />
      </div>
      <Phone className={styles.phone} data-phone {...PROJECT_LOOKS[study.slug].bar}>
        <Footage slug={study.slug} kind="mobile" alt={study.after.mobile.alt} sizes="280px" eager={eager} mode={mode} />
      </Phone>
    </div>
  );
}

export function Scene({ study, action = "View project", eager }: { study: CaseStudy; action?: string; eager?: boolean }) {
  return (
    <article data-scene className={styles.scene} style={groundOf(study)}>
      <Devices study={study} eager={eager} />
      <div className={styles.words}>
        <h3 className={styles.name}>{shortName(study)}</h3>
        <p className={styles.line}>{PROJECT_LOOKS[study.slug].line}</p>
        <Link href={`/work/${study.slug}`} className={styles.link}>
          {action}
          <span className="sr-only">: {study.name}</span>
        </Link>
        <p className={styles.status}>{statusOf(study)}</p>
      </div>
    </article>
  );
}

export function WorkFilm({ studies }: { studies: CaseStudy[] }) {
  return (
    <section aria-labelledby="film-title" className={styles.film}>
      <h2 id="film-title" className="sr-only">Recent work</h2>
      {studies.map((study, i) => (
        <Scene key={study.slug} study={study} eager={i === 0} />
      ))}
    </section>
  );
}
