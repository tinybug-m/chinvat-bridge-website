"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { AuditStage } from "@/lib/seo-audit/types";

/*
 * What the visitor watches while an audit runs: the site's name, a clock, a bar that never stands
 * still and the four steps. Google's speed test is most of the wait and reports nothing until it
 * ends, so the bar moves on time within a step, slowing as it nears the step's end: it shows that
 * work is going on and claims no percentage. Stays up until the last step is done.
 */

const STAGES: { key: AuditStage; label: string; note: string; from: number; to: number; pace: number }[] = [
  { key: "page", label: "Opening the website", note: "Fetching the page as a search engine would.", from: 2, to: 14, pace: 3 },
  { key: "site", label: "Looking around the site", note: "Reading robots.txt and the sitemap, and testing links.", from: 14, to: 40, pace: 8 },
  { key: "analyse", label: "Running the checks", note: "Titles, headings, links, images and structured data.", from: 40, to: 48, pace: 2 },
  { key: "performance", label: "Google is testing the speed on a phone", note: "The longest step, usually 20 to 60 seconds.", from: 48, to: 97, pace: 28 },
];

const host = (target: string) => target.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0];

export function AuditProgress({ stage, target }: { stage: AuditStage; target: string }) {
  const current = Math.max(0, STAGES.findIndex((s) => s.key === stage));
  const step = STAGES[current];
  const [elapsed, setElapsed] = useState(0);
  const [stageStart, setStageStart] = useState({ stage, at: 0 });
  const ref = useRef<HTMLDivElement>(null);

  if (stageStart.stage !== stage) setStageStart({ stage, at: elapsed });

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setElapsed((Date.now() - started) / 1000), 250);
    return () => clearInterval(timer);
  }, []);

  // On a phone the keyboard and the form can leave the progress below the fold.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);

  const inStage = Math.max(0, elapsed - stageStart.at);
  const width = step.from + (step.to - step.from) * (1 - Math.exp(-inStage / step.pace));
  const seconds = Math.floor(elapsed);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div ref={ref} data-audit-progress className="mt-10 scroll-my-24 border border-line-strong bg-paper-raised p-6 sm:p-8 print:hidden">
      <p role="status" className="sr-only">
        Step {current + 1} of {STAGES.length}: {step.label}
      </p>
      <div aria-hidden>
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <p className="font-display text-heading font-medium break-words text-ink">Auditing {host(target)}</p>
            <p className="mt-2 text-small text-ink-soft">
              {seconds >= 60 ? "Still working. Slow websites take Google longer to test." : "Usually takes about a minute. Keep this page open."}
            </p>
          </div>
          <p className="shrink-0 font-display text-heading font-medium text-cobalt-700 tabular-nums">{clock}</p>
        </div>

        <div className="relative mt-6 h-2 overflow-hidden rounded-full bg-line">
          <div className="relative h-full overflow-hidden rounded-full bg-cobalt-700 transition-[width] duration-300 ease-linear" style={{ width: `${width}%` }}>
            <span className="absolute inset-y-0 left-0 w-1/3 animate-[seo-audit-sweep_1.6s_linear_infinite] bg-gradient-to-r from-transparent via-paper/60 to-transparent motion-reduce:hidden" />
          </div>
        </div>

        <ol className="mt-6 list-none space-y-4">
          {STAGES.map((s, i) => (
            <li key={s.key} className="flex items-start gap-4">
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center">
                {i < current ? (
                  <svg viewBox="0 0 20 20" className="size-5 text-signal-success">
                    <path d="m4 10.5 4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2" />
                  </svg>
                ) : i === current ? (
                  <span className="size-5 animate-spin rounded-full border-2 border-line-strong border-t-cobalt-700 motion-reduce:animate-pulse" />
                ) : (
                  <span className="size-2 rounded-full bg-line-strong" />
                )}
              </span>
              <span className="min-w-0">
                <span className={cn("block text-body", i === current ? "font-medium text-ink" : i < current ? "text-ink" : "text-ink-muted")}>{s.label}</span>
                {i === current ? <span className="mt-0.5 block text-small text-ink-soft">{s.note}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
