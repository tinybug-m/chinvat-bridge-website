"use client";

import Image from "next/image";
import { type CSSProperties, memo, useCallback, useEffect, useRef, useState } from "react";
import { Container } from "@/components/system/Container";
import { Seam } from "@/components/system/Seam";
import { ThreeStage } from "@/components/three/core/ThreeStage";
import type { StageHandle } from "@/components/three/core/types";
import { BRIDGE_POSTERS, BRIDGE_SEAM } from "@/components/three/scenes/bridge/config";
import { bridgeLayout, type DeckTrace, deckTrace } from "@/components/three/scenes/bridge/path";
import type { HomePage } from "@/lib/content/schema";
import { cn } from "@/lib/utils";
import { SeamSlider } from "./SeamSlider";
import { SWEEP_FROM, SWEEP_MIN_PX, SWEEP_TO, sweepValue } from "./sweep";
import "../services/energy/energy.css";

/*
 * The seam, its stage and the caption that follows it. The value is the
 * share modernised (0..100); the seam sits at (100 - value)% of the stage
 * width, loose stone slabs on its left, one level deck on its right.
 *
 * Scrolling moves it: as the stage rises through the viewport the seam
 * sweeps from today (0) to the future (100), and back as the page scrolls
 * up. The slider is a manual override: the value the visitor sets fades back
 * into the scroll position over the next stretch of scrolling (never a snap),
 * and a keyboard user on the handle is left alone. Reduced motion and no JS
 * never scroll-drive it.
 *
 * The caption under the stage names the one pair the seam is crossing (see
 * crossing()), so the five comparisons are read one at a time as the seam
 * sweeps instead of as a list. It sits right under the stage, so it follows
 * the value directly and needs no gate of its own.
 *
 * The fractional value lives in a ref and goes straight to --seam (the line,
 * the handle, the poster split; set on the frame only) and the scene; React
 * only hears about whole steps, which is all the slider and the caption
 * need. There is exactly one ease: scroll and the slider both set a
 * target and one rAF loop carries the value to it (quicker while the visitor
 * is dragging, so the handle stays under the pointer). The scene takes that
 * eased value as is and does not smooth it again.
 *
 * Without WebGL, under reduced motion or before the canvas is live, two
 * posters (all drawn, all built) are split at the seam with a clip-path, so
 * the control still shows what it does. They are cover-fitted, and the scene
 * crops its view the same way, so poster and canvas show the same picture.
 */

const loadBridgeScene = () => import("@/components/three/scenes/bridge");

/** The Approach copy the seam needs (the homepage's bridge_seam block). */
export type SeamContent = Pick<HomePage["blocks"][3], "pairs" | "leftLabel" | "rightLabel" | "controlLabel">;
type Pair = SeamContent["pairs"][number];

/** Pair i is built once the seam has passed (i + 0.5) / rows. */
export function modernisedCount(value: number, rows: number) {
  let count = 0;
  for (let i = 0; i < rows; i++) if (value / 100 + 1e-6 >= (i + 0.5) / rows) count++;
  return count;
}

/**
 * The pair the seam is crossing. Each pair owns one fifth of the sweep (pair i from i * 20 to
 * (i + 1) * 20) and is built at its midpoint, the same point modernisedCount counts it: so at 0 the
 * caption shows the first pair as it is today, at 10 that pair turns built, at 20 the next pair
 * comes in as it is today, and so on to 100, where the last pair is built. Every pair is seen in
 * both states on the way across, and scrolling back plays it in reverse.
 */
export function crossing(value: number, rows: number) {
  const index = Math.min(rows - 1, Math.floor((value * rows) / 100));
  return { index, built: modernisedCount(value, rows) > index };
}

const posterLayer = cn(
  "absolute inset-0 transition-opacity delay-300 duration-[400ms] ease-out-quart",
  "group-data-[stage-state=live]/stage:opacity-0",
);

/*
 * The stage runs edge to edge, so the poster is always as wide as the viewport. A narrower "sizes"
 * (it used to say 86rem from 90rem up) makes the browser lay out object-cover against a smaller
 * intrinsic size than the box it fills, and the poster then shows larger and lower than the canvas.
 */
const POSTER_SIZES = "100vw";

/** A value the visitor set fades back into the scroll position over this much scrolling (px). */
const HOLD_FADE = 320;
/** Time constant (ms) of the ease that carries the seam to its scroll position, so wheel notches glide. */
const FOLLOW_MS = 110;
/** The same ease, tighter, while the slider is in use: the handle must stay close to the pointer. */
const DRAG_FOLLOW_MS = 45;

const seamOffset = (value: number) => `${100 - value}%`;

/*
 * The energy wire (EnergyFlow) hands its energy to the bridge itself: it comes down onto the far
 * end of the saffron inlay, on the far plinth, as the sweep starts (value 0); the deck carries it
 * down its middle, the energy keeping to where the seam crosses it, so the built deck is the powered
 * part; and it leaves from the near plinth's outer edge as the sweep ends (value 100). The line is
 * the built path projected by the scene's own camera (deckTrace), so it lies on the deck at every
 * stage aspect; the ports and the keepout (the plinths and the deck, so the wire never cuts across
 * the stone on its way in or out) are shares of the frame. data-energy-sweep times the hand-over to
 * the sweep (sweep.ts), and the wire's arrival sets data-energized, which powers the seam and the
 * deck's line (bridge.css).
 */
const PATH = bridgeLayout();

function deckPorts({ line, boxes }: DeckTrace) {
  const [fx, fy] = line[0];
  const [nx, ny] = line[line.length - 1];
  return JSON.stringify({
    ins: [
      { x: fx, y: fy, dir: "down" },
      { x: fx, y: fy, dir: "left" },
    ],
    // Out sideways off the near plinth, or down where a narrow stage has cut the path at its side.
    outs: [{ x: nx, y: ny, dir: nx > 0 ? "left" : "down" }],
    keepout: boxes,
  });
}

/** Until the stage is measured: the stage's 16:9 shape. */
const FIRST_PORTS = deckPorts(deckTrace(PATH, 16 / 9));

/*
 * Runs while the HTML is parsed, right after the stage: puts the seam where the scroll already is
 * before the first paint. Without it the server's 50 shows until hydration (a reload part-way down
 * the page, or a jump to #approach), and the poster visibly jumps from a half split to the real one
 * once React takes over. Reduced motion and no JS keep the server value.
 */
const FIRST_SEAM = `(function(s){try{
if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
var f=s.previousElementSibling,r=f.getBoundingClientRect(),h=innerHeight,
n=Math.max((${SWEEP_FROM}-${SWEEP_TO})*h,${SWEEP_MIN_PX}),
v=Math.round(Math.min(1,Math.max(0,(${SWEEP_FROM}*h-(r.top+r.height/2))/n))*100);
f.style.setProperty("--seam",(100-v)+"%");}catch(e){}})(document.currentScript)`;

/** The two posters, split at --seam. Static, so scroll-driven re-renders skip it. */
const Posters = memo(function Posters() {
  return (
    <div data-layer="poster" className={posterLayer}>
      <div className="absolute inset-0 [clip-path:inset(0_calc(100%-var(--seam))_0_0)]">
        <Image src={BRIDGE_POSTERS.drawn} alt="" fill sizes={POSTER_SIZES} className="object-cover dark:hidden" />
        <Image src={BRIDGE_POSTERS.drawnDark} alt="" fill sizes={POSTER_SIZES} className="hidden object-cover dark:block" />
      </div>
      <div className="absolute inset-0 [clip-path:inset(0_0_0_var(--seam))]">
        <Image src={BRIDGE_POSTERS.built} alt="" fill sizes={POSTER_SIZES} className="object-cover dark:hidden" />
        <Image src={BRIDGE_POSTERS.builtDark} alt="" fill sizes={POSTER_SIZES} className="hidden object-cover dark:block" />
      </div>
    </div>
  );
});

/*
 * The live line under the stage: today -> next for the pair the seam is crossing. All five pairs
 * sit in one grid cell, so the line keeps the height of the tallest (two lines on a phone) and the
 * page never shifts when the pair changes; only the current one is visible, the rest are hidden
 * from assistive tech too. Until the seam passes the pair's midpoint, today carries the weight and
 * the next state waits in soft ink; past it, today is struck through and the next state is set in
 * ink. A change of pair is a short crossfade, the old line leaving upwards as the seam builds (and
 * downwards on the way back); under reduced motion it simply swaps.
 */
const PairLine = memo(function PairLine({ pairs, index, built }: { pairs: readonly Pair[]; index: number; built: boolean }) {
  return (
    <p data-testid="approach-pair" data-pair={index} data-state={built ? "built" : "drawn"} className="mt-3 grid">
      {pairs.map(({ current: today, future }, i) => {
        const done = i < index || (i === index && built);
        return (
          <span
            key={today.label}
            aria-hidden={i === index ? undefined : true}
            className={cn(
              "col-start-1 row-start-1 flex flex-wrap items-baseline gap-x-3 gap-y-1",
              "ease-out-quart motion-safe:transition-[opacity,translate,visibility] motion-safe:duration-[320ms]",
              i === index ? "opacity-100" : "invisible opacity-0",
              i < index && "motion-safe:-translate-y-2",
              i > index && "motion-safe:translate-y-2",
            )}
          >
            <span
              className={cn(
                "text-subheading transition-colors duration-200",
                done ? "text-ink-soft line-through decoration-ink-muted decoration-1" : "font-medium text-ink",
              )}
            >
              {today.label}
            </span>
            {/* The arrow travels with the next label, so a wrapped pair reads "today" / "→ next". */}
            <span className="inline-flex items-baseline gap-x-3">
              <span aria-hidden="true" className="text-subheading text-ink-muted">
                &rarr;
              </span>
              <span className="sr-only">to</span>
              <span
                className={cn(
                  "font-display text-heading transition-colors duration-200",
                  done ? "font-medium text-ink" : "text-ink-soft",
                )}
              >
                {future.label}
              </span>
            </span>
          </span>
        );
      })}
    </p>
  );
});

/** The deck's line in the stage's pixels. */
const deckPath = ({ width, height, trace }: { width: number; height: number; trace: DeckTrace }) =>
  trace.line.map(([x, y], i) => `${i ? "L" : "M"}${Math.round(x * width * 10) / 10} ${Math.round(y * height * 10) / 10}`).join("");

/** Server render; constant, so React never rewrites what drive() sets. */
const INITIAL_STYLE = { "--seam": seamOffset(BRIDGE_SEAM.initial) } as CSSProperties;

export function BridgeSeam({ className, content }: { className?: string; content: SeamContent }) {
  const [value, setValue] = useState<number>(BRIDGE_SEAM.initial);
  /** The deck's line at the stage's measured size, in its pixels. */
  const [deck, setDeck] = useState<{ width: number; height: number; trace: DeckTrace } | null>(null);
  const trace = useRef<DeckTrace | null>(null);
  const headRef = useRef<SVGSVGElement>(null);
  const handle = useRef<StageHandle>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const fraction = useRef<number>(BRIDGE_SEAM.initial);
  const shown = useRef<number>(BRIDGE_SEAM.initial);
  const target = useRef<number>(BRIDGE_SEAM.initial);
  /** The visitor's last value, as its distance from the scroll position at the time, and where the page was. */
  const manual = useRef<{ at: number; offset: number } | null>(null);
  const sweepAt = useRef(() => BRIDGE_SEAM.initial as number);
  /** Starts the ease toward target (set while the effect is live); null under reduced motion, where values apply at once. */
  const startEase = useRef<((tau: number) => void) | null>(null);
  /** True while the slider's own value, not the eased one, is what the slider and the caption show. */
  const owned = useRef(false);

  /** Where the seam crosses the deck's line (clamped to its ends): the head of the energy on the bridge. */
  const placeHead = useCallback((next: number) => {
    const line = trace.current?.line;
    const frame = frameRef.current;
    if (!line || !frame) return;
    const x = Math.min(line[0][0], Math.max(line[line.length - 1][0], 1 - next / 100));
    let i = 1;
    while (i < line.length - 1 && line[i][0] > x) i++;
    const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
    const y = x0 === x1 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    frame.style.setProperty("--deck-x", `${x * 100}%`);
    frame.style.setProperty("--deck-y", `${y * 100}%`);
    // The wire's own head shows the energy before the sweep and after it.
    headRef.current?.toggleAttribute("data-away", next <= 0 || next >= 100);
  }, []);

  const drive = useCallback(
    (next: number) => {
      if (next === fraction.current) return;
      fraction.current = next;
      frameRef.current?.style.setProperty("--seam", seamOffset(next));
      placeHead(next);
      handle.current?.set("built", next / 100);
      // The slider's value was set when it moved; the eased fraction only catches up with it.
      if (owned.current) return;
      // Whole steps only: the slider and the caption follow the rounded value.
      const rounded = Math.round(next);
      if (rounded === shown.current) return;
      shown.current = rounded;
      setValue(rounded);
    },
    [placeHead],
  );

  // The deck's line follows the stage's size: its aspect changes the crop (stageTan).
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const next = deckTrace(PATH, width / height);
      trace.current = next;
      setDeck({ width, height, trace: next });
      placeHead(fraction.current);
    });
    ro.observe(frame);
    return () => ro.disconnect();
  }, [placeHead]);

  const slide = useCallback(
    (next: number) => {
      manual.current = { at: window.scrollY, offset: next - sweepAt.current() };
      target.current = next;
      // The slider and the caption take the visitor's value at once (a held key steps from it, not from the eased one).
      owned.current = true;
      shown.current = next;
      setValue(next);
      if (startEase.current) startEase.current(DRAG_FOLLOW_MS);
      else drive(next);
    },
    [drive],
  );

  useEffect(() => {
    handle.current?.set("built", BRIDGE_SEAM.initial / 100);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = rootRef.current;
    const frame = frameRef.current;
    if (!root || !frame) return;
    const thumb = frame.querySelector<HTMLElement>("[role=slider]");

    // The height is kept until the width changes: a phone's address bar growing or shrinking
    // resizes the window height and would otherwise move the seam with no scrolling.
    let vh = window.innerHeight;
    let width = window.innerWidth;
    sweepAt.current = () => {
      const rect = frame.getBoundingClientRect();
      return sweepValue(rect.top + rect.height / 2, vh);
    };

    let queued = 0;
    let easing = 0;
    let last = 0;
    let tau = FOLLOW_MS;
    // Eases the fractional value toward the scroll position, so the line, the posters and the
    // scene all move smoothly together instead of in whole-percent jumps.
    const ease = (now: number) => {
      // The first frame's timestamp can predate begin()'s performance.now() on a busy main thread; a negative
      // step would fling the value far past either end.
      const dt = Math.max(0, Math.min(64, now - last));
      last = now;
      const gap = target.current - fraction.current;
      const next = Math.abs(gap) < 0.05 ? target.current : fraction.current + gap * (1 - Math.exp(-dt / tau));
      drive(next);
      easing = next === target.current ? 0 : requestAnimationFrame(ease);
    };
    const begin = (time: number) => {
      tau = time;
      if (easing) return;
      last = performance.now();
      easing = requestAnimationFrame(ease);
    };
    startEase.current = begin;
    const follow = (jump = false) => {
      queued = 0;
      // Someone using the keyboard on the handle owns the value (focusing it can scroll the page a long way).
      if (thumb?.matches(":focus-visible")) return;
      let next = sweepAt.current();
      const held = manual.current;
      if (held) {
        const fade = 1 - Math.abs(window.scrollY - held.at) / HOLD_FADE;
        if (fade <= 0) manual.current = null;
        else next = Math.min(100, Math.max(0, next + held.offset * fade));
      }
      target.current = next;
      owned.current = false;
      if (jump) drive(next);
      else begin(FOLLOW_MS);
    };
    const onScroll = () => {
      if (!queued) queued = requestAnimationFrame(() => follow());
    };
    // Only a width change (a real re-layout) re-targets; a height-only resize is the phone's address bar.
    const onResize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      vh = window.innerHeight;
      onScroll();
    };

    // Only listen while the stage is near the screen; the last call on the way out settles the end value.
    let listening = false;
    const listen = (on: boolean) => {
      if (on === listening) return;
      listening = on;
      const method = on ? "addEventListener" : "removeEventListener";
      window[method]("scroll", onScroll, { passive: true });
      window[method]("resize", onResize);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        listen(entry.isIntersecting);
        follow(true);
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(root);
    follow(true);
    return () => {
      observer.disconnect();
      listen(false);
      cancelAnimationFrame(queued);
      cancelAnimationFrame(easing);
      startEase.current = null;
    };
  }, [drive]);

  const rows = content.pairs.length;
  const count = modernisedCount(value, rows);
  const pair = crossing(value, rows);
  const crossed = content.pairs[pair.index];
  const valueText = `${value}% modernised: ${crossed.current.label} to ${crossed.future.label}`;

  return (
    <div ref={rootRef} className={className}>
      <figure className="m-0">
        <div aria-hidden="true" className="mb-4">
          <Container className="flex justify-between gap-4 text-small text-ink-muted">
            <span data-energy-text="">{content.leftLabel}</span>
            <span data-energy-text="" className="text-right">{content.rightLabel}</span>
          </Container>
        </div>
        <div ref={frameRef} className="relative mx-auto max-w-[90rem] overflow-x-clip" data-seam-value={value} data-energy-ports={deck ? deckPorts(deck.trace) : FIRST_PORTS} data-energy-sweep="" style={INITIAL_STYLE} suppressHydrationWarning>
          <ThreeStage
            id="bridge"
            load={loadBridgeScene}
            handleRef={handle}
            className="aspect-[4/3] max-h-[560px] w-full overflow-hidden sm:aspect-[16/9] lg:aspect-[21/9] min-[90rem]:[mask-image:linear-gradient(to_right,transparent,#000_3%,#000_90%,transparent)]"
            mountMargin="25% 0px"
            releaseMargin="200% 0px"
            reducedMotion="fallback"
          >
            <Posters />
          </ThreeStage>

          {/*
            * The energy on the bridge, down the middle of the deck: ahead of it the drawn, dashed way
            * across (over the loose slabs it is only inferred), behind it the built ink line, cut at the
            * energy's head, which the seam carries down the deck (placeHead; bridge.css, energy.css).
            */}
          {deck ? (
            <>
              <svg aria-hidden="true" viewBox={`0 0 ${deck.width} ${deck.height}`} className="pointer-events-none absolute inset-0 size-full overflow-visible">
                <path className="energy-track" d={deckPath(deck)} />
              </svg>
              <svg aria-hidden="true" viewBox={`0 0 ${deck.width} ${deck.height}`} className="deck-wire pointer-events-none absolute inset-0 size-full overflow-visible [clip-path:inset(-8px_-8px_-8px_var(--deck-x))]">
                <path className="energy-wire" d={deckPath(deck)} />
              </svg>
              <svg ref={headRef} aria-hidden="true" viewBox="-12 -12 24 24" className="deck-head energy-head pointer-events-none absolute top-[var(--deck-y)] left-[var(--deck-x)] size-6 -translate-1/2 overflow-visible" data-away="">
                <defs>
                  <radialGradient id="deck-halo">
                    <stop offset="0" stopColor="var(--color-cobalt-600)" stopOpacity="0.32" />
                    <stop offset="1" stopColor="var(--color-cobalt-600)" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <circle r="12" fill="url(#deck-halo)" />
                <circle className="energy-bead" r="2.25" />
              </svg>
            </>
          ) : null}
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[clamp(4px,var(--seam),calc(100%_-_4px))]">
            <Seam node={0} className="bridge-seam h-full -translate-x-1/2 bg-ink" />
          </div>

          <SeamSlider
            value={value}
            min={BRIDGE_SEAM.min}
            max={BRIDGE_SEAM.max}
            valueText={valueText}
            labelledBy="approach-seam-label"
            onValueChange={slide}
          />
        </div>
        <script dangerouslySetInnerHTML={{ __html: FIRST_SEAM }} />

        {/*
          * The caption: the slider's label, five ticks (one per pair, ink once built; decorative, the
          * valuetext and the line below carry it), then the live line naming the pair being crossed.
          * It replaces the old count readout; no aria-live, it would chatter all through a scroll.
          */}
        <Container as="figcaption" className="mt-5 md:mt-6">
          <div className="flex items-center justify-between gap-6 text-small">
            <span id="approach-seam-label" className="font-medium text-ink">
              {content.controlLabel}
            </span>
            <span aria-hidden="true" className="flex gap-1.5">
              {content.pairs.map(({ current: item }, i) => (
                <span
                  key={item.label}
                  className={cn("h-0.5 w-5 transition-colors duration-200", i < count ? "bg-ink" : "bg-line-strong")}
                />
              ))}
            </span>
          </div>
          <PairLine pairs={content.pairs} index={pair.index} built={pair.built} />
        </Container>
      </figure>
    </div>
  );
}
