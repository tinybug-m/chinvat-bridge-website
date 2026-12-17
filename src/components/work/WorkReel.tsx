"use client";

import { useEffect, useRef, useState } from "react";
import { ButtonLink } from "@/components/system/Button";
import { Container } from "@/components/system/Container";
import { Section } from "@/components/system/Section";
import { SectionHeading } from "@/components/system/SectionHeading";
import type { CaseStudy } from "@/data/case-studies";
import { Devices } from "./WorkFilm";
import { PROJECT_LOOKS, shortName, statusOf } from "./looks";
import styles from "./reel.module.css";

/*
 * The homepage's recent work, on the site's own paper: a screen and a phone that play through the projects. The line under each
 * name fills while its footage runs, then the next one comes on. Choosing a name shows that project
 * and stops the reel; so does the pause button. It only runs while on screen, and never by itself
 * under reduced motion. Every project's devices are mounted, stacked, with their first frames loaded, and
 * the next film downloads as soon as the current one has, so a change never waits for the network.
 */

/** The shortest film, so the next project comes on before any of them starts again. */
const SCENE_MS = 11750;

export function WorkReel({ heading, studies }: { heading: string; studies: CaseStudy[] }) {
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);
  const [visible, setVisible] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const study = studies[index];
  const next = (index + 1) % studies.length;
  /** Projects whose film has downloaded. */
  const [ready, setReady] = useState<string[]>([]);
  const running = auto && visible;

  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Section id="work" labelledBy="work-title">
      <Container>
        <div ref={root}>
          <SectionHeading id="work-title" measure="max-w-[12ch]">
            {heading}
          </SectionHeading>
          <div className={styles.stage}>
            <div key={`${study.slug}-words`} className={styles.words}>
              <p className="text-small text-ink-muted">{statusOf(study)}</p>
              <h3 className="mt-3 font-display text-title font-medium text-ink">{shortName(study)}</h3>
              <p className="mt-5 max-w-[24ch] text-lede text-pretty text-ink-soft">{PROJECT_LOOKS[study.slug].line}</p>
              <ButtonLink href={`/work/${study.slug}`} variant="secondary" arrow="right" className="mt-8">
                View project<span className="sr-only">: {study.name}</span>
              </ButtonLink>
            </div>
            <div className={styles.scenes}>
              {studies.map((item, i) => (
                <div key={item.slug} data-on={i === index || undefined} className={styles.scene}>
                  <Devices
                    study={item}
                    mode={i === index ? "play" : i === next && ready.includes(study.slug) ? "load" : "wait"}
                    onReady={() => setReady((slugs) => (slugs.includes(item.slug) ? slugs : [...slugs, item.slug]))}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className={styles.bar}>
            <button type="button" className={styles.pause} aria-label={auto ? "Pause the reel" : "Play the reel"} onClick={() => setAuto(!auto)}>
              <svg aria-hidden viewBox="0 0 20 20" fill="currentColor">
                {auto ? <path d="M6 4h3v12H6zM11 4h3v12h-3z" /> : <path d="M6.5 3.8v12.4L16 10z" />}
              </svg>
            </button>
            <ul className={styles.names}>
              {studies.map((item, i) => (
                <li key={item.slug}>
                  <button
                    type="button"
                    aria-pressed={i === index}
                    className={styles.pick}
                    onClick={() => {
                      setAuto(false);
                      setIndex(i);
                    }}
                  >
                    <span className={styles.track}>
                      {i === index ? (
                        <span
                          className={auto ? styles.fill : styles.full}
                          style={{ animationDuration: `${SCENE_MS}ms`, animationPlayState: running ? "running" : "paused" }}
                          onAnimationEnd={() => setIndex(next)}
                        />
                      ) : null}
                    </span>
                    {shortName(item)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Container>
    </Section>
  );
}
