"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CaseStudy } from "@/data/case-studies";
import { whenLoadedAndIdle } from "@/lib/after-load";
import { cn } from "@/lib/utils";
import { Phone } from "./Phone";
import { PROJECT_LOOKS, groundOf, shortName, statusOf } from "./looks";
import styles from "./film.module.css";

/*
 * One full screen per project, lit in the project's own colour, with real footage of its site in use
 * on a large angled screen and a phone in front. Scenes are sticky, so each one slides over the last.
 */

/** Data saver, where the browser reports it (Chrome and Android). */
const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/*
 * One device's picture. Footage is fetched only when it is on screen and the page
 * itself has finished loading: AV1 where the browser plays it,
 * H.264 elsewhere, and a smaller file on phones (scripts/work/encode-film.sh makes all four). It
 * starts on the page before its entrance animation, so when it won't run (reduced motion, data saver,
 * a phone in low power mode) the finished page is shown instead.
 */
function Footage({ slug, kind, alt, sizes, eager }: { slug: string; kind: "desktop" | "mobile"; alt: string; sizes: string; eager?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState(false);
  const loading = eager ? "eager" : undefined;
  const file = `/work/film/${slug}-${kind}`;

  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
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
    void whenLoadedAndIdle(abort.signal).then(() => !abort.signal.aborted && observer.observe(video));
    return () => {
      abort.abort();
      observer.disconnect();
    };
  }, []);

  return (
    <>
      <Image src={`${file}-start.jpg`} alt="" fill sizes={sizes} loading={loading} className={cn(styles.still, "motion-reduce:hidden")} />
      <Image src={`${file}.jpg`} alt={alt} fill sizes={sizes} loading={loading} className={cn(styles.still, !still && "motion-safe:opacity-0")} />
      <video ref={ref} muted loop playsInline preload="none" aria-hidden tabIndex={-1} className={cn(styles.video, still && "hidden")}>
        <source media="(max-width: 1023px)" src={`${file}-small.av1.mp4`} type={AV1} />
        <source media="(max-width: 1023px)" src={`${file}-small.mp4`} type="video/mp4" />
        <source src={`${file}.av1.mp4`} type={AV1} />
        <source src={`${file}.mp4`} type="video/mp4" />
      </video>
    </>
  );
}

const AV1 = 'video/mp4; codecs="av01.0.08M.08"';

export function Devices({ study, eager }: { study: CaseStudy; eager?: boolean }) {
  return (
    <div className={styles.set}>
      <div className={styles.screen} data-screen>
        <Footage slug={study.slug} kind="desktop" alt={study.after.desktop.alt} sizes="(min-width: 1024px) 100vw, 150vw" eager={eager} />
      </div>
      <Phone className={styles.phone} data-phone {...PROJECT_LOOKS[study.slug].bar}>
        <Footage slug={study.slug} kind="mobile" alt={study.after.mobile.alt} sizes="280px" eager={eager} />
      </Phone>
    </div>
  );
}

export function Scene({ study, action = "View project" }: { study: CaseStudy; action?: string }) {
  return (
    <article data-scene className={styles.scene} style={groundOf(study)}>
      <Devices study={study} />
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
      {studies.map((study) => (
        <Scene key={study.slug} study={study} />
      ))}
    </section>
  );
}
