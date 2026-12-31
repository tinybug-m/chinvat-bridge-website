"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/system/Button";
import { track } from "@/components/site/Analytics";
import { PAGES_PER_DAY, SAVED_HOURS, ago } from "@/lib/seo-audit/limits";
import type { AuditEvent, AuditReport, AuditStage } from "@/lib/seo-audit/types";
import { AuditProgress } from "./AuditProgress";
import { AuditReportView, type PerformanceState } from "./AuditReport";

/*
 * The audit form and its live progress. Posts to /api/seo-audit and reads the newline-delimited JSON
 * stream as it arrives: the progress panel (AuditProgress) shows each step, the report renders as soon as the crawl is done, and
 * PageSpeed results fold in when Google answers. The audited address goes into ?url= so the page
 * can be shared; opening such a link asks the API (people only, never crawlers), unless this tab
 * audited the same address in the last half hour. A page audited in the last day comes back as its saved
 * report, from this tab or from the API ("saved" event), with its age and a button to check it again for
 * someone who has just changed their site. When that is refused, the report on screen stays.
 */

type State =
  | { status: "idle" }
  | { status: "running"; target: string; runId: number; stage: AuditStage; report: AuditReport | null; performance: PerformanceState }
  | { status: "done"; report: AuditReport; performance: PerformanceState }
  | { status: "error"; message: string };

const SAVED_FOR_MS = 30 * 60 * 1000;
const savedKey = (target: string) => `seo-audit:v2:${target.trim().toLowerCase()}`;
type Saved = { at: number; report: AuditReport; performance: PerformanceState };

function readSaved(target: string): Saved | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(savedKey(target)) ?? "null") as Saved | null;
    return saved && Date.now() - saved.at < SAVED_FOR_MS ? saved : null;
  } catch {
    return null;
  }
}

function writeSaved(target: string, saved: Saved) {
  try {
    sessionStorage.setItem(savedKey(target), JSON.stringify(saved));
  } catch {
    // Storage full or blocked: the next refresh simply runs the audit again.
  }
}

const looksAutomated = () => navigator.webdriver || /bot|crawl|spider|slurp|lighthouse|headless/i.test(navigator.userAgent);

export function SeoAuditTool() {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });
  const abort = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef("");
  /** Set when the result on screen is an earlier one (this tab's copy, or the API's) rather than run now. */
  const [saved, setSaved] = useState<{ at: number; ago: string } | null>(null);
  /** Why "Check again" was refused, beside the report it leaves on screen. */
  const [refusal, setRefusal] = useState<string | null>(null);
  const shown = useRef<Saved | null>(null);

  const run = useCallback(async (target: string, fresh = false) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    // A new clock for each run.
    const runId = Date.now();
    setUrl(target);
    const before = fresh ? shown.current : null;
    setSaved(null);
    setRefusal(null);
    targetRef.current = target;
    setState({ status: "running", target, runId, stage: "page", report: null, performance: { status: "idle" } });

    let response: Response;
    try {
      response = await fetch("/api/seo-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fresh ? { url: target, fresh } : { url: target }),
        signal: controller.signal,
      });
    } catch {
      if (!controller.signal.aborted) setState({ status: "error", message: "We couldn’t reach the audit service. Check your connection and try again." });
      return;
    }
    if (!response.ok || !response.body) {
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      const message = body?.error?.message ?? "The audit could not start. Please try again.";
      if (before) {
        setSaved({ at: before.at, ago: ago(before.at, Date.now()) });
        setRefusal(message);
        setState({ status: "done", report: before.report, performance: before.performance });
      } else {
        setState({ status: "error", message });
      }
      return;
    }

    // Counted without the address: the audited site is the visitor's business, not GA's.
    track("seo_audit_start");
    const shared = new URL(window.location.href);
    shared.searchParams.set("url", target);
    window.history.replaceState(null, "", shared);

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let report: AuditReport | null = null;
    let performance: PerformanceState = { status: "idle" };
    let failed = false;
    let finished = false;
    const apply = (event: AuditEvent) => {
      switch (event.type) {
        case "stage":
          if (event.stage === "performance") performance = { status: "running" };
          setState({ status: "running", target, runId, stage: event.stage, report, performance });
          break;
        case "saved":
          setSaved({ at: Date.parse(event.at), ago: ago(Date.parse(event.at), Date.now()) });
          break;
        case "report":
          report = event.report;
          setState({ status: "running", target, runId, stage: "performance", report, performance });
          break;
        case "performance":
          report = event.report;
          performance = { status: "done", performance: event.performance };
          break;
        case "performance-unavailable":
          performance = { status: "unavailable", reason: event.reason };
          break;
        case "error":
          failed = true;
          track("seo_audit_error");
          setState({ status: "error", message: event.message });
          break;
        case "done":
          finished = true;
          if (!failed && report) {
            setState({ status: "done", report, performance });
            track("seo_audit_complete", { score: report.score ?? -1, speed_measured: performance.status === "done" });
          }
          break;
      }
    };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) if (line.trim()) apply(JSON.parse(line) as AuditEvent);
      }
      // The stream ended without "done": the server's time ran out.
      if (!failed && !finished) {
        setState(report ? { status: "done", report, performance: { status: "unavailable", reason: "Performance took too long to measure." } } : { status: "error", message: "The audit stopped before it finished. Please try again." });
      }
    } catch {
      if (controller.signal.aborted) return;
      setState(report ? { status: "done", report, performance: { status: "unavailable", reason: "The connection closed before performance was measured." } } : { status: "error", message: "The connection dropped during the audit. Please try again." });
    }
  }, []);

  // A finished audit is kept for this tab, so a refresh shows it instead of running it again.
  useEffect(() => {
    if (state.status !== "done") return;
    const at = saved?.at ?? Date.now();
    shown.current = { at, report: state.report, performance: state.performance };
    if (saved || !targetRef.current) return;
    // Without speed the result is incomplete: a refresh should try Google's test again.
    if (state.performance.status === "unavailable") return;
    writeSaved(targetRef.current, shown.current);
  }, [state, saved]);

  // A shared link (?url=) asks for the audit, for people only, unless this tab has it saved.
  useEffect(() => {
    const shared = new URLSearchParams(window.location.search).get("url");
    if (!shared || looksAutomated()) return;
    // After the first paint, so the page shows before the audit takes over.
    const start = setTimeout(() => {
      const copy = readSaved(shared);
      if (!copy) return void run(shared);
      targetRef.current = shared;
      setUrl(shared);
      setSaved({ at: copy.at, ago: ago(copy.at, Date.now()) });
      setState({ status: "done", report: copy.report, performance: copy.performance });
    }, 0);
    return () => {
      clearTimeout(start);
      abort.current?.abort();
    };
  }, [run]);

  const hasReport = (state.status === "running" && state.report) || state.status === "done";
  useEffect(() => {
    if (hasReport) resultsRef.current?.focus({ preventScroll: true });
  }, [hasReport]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const target = url.trim();
    if (!target) {
      inputRef.current?.focus();
      setState({ status: "error", message: "Enter a web address to audit." });
      return;
    }
    void run(target);
  };

  const running = state.status === "running";

  return (
    <div>
      <form onSubmit={submit} noValidate className="print:hidden" aria-describedby="seo-audit-hint">
        <label htmlFor="seo-audit-url" className="mb-2 block text-small font-medium text-ink">
          Website address
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            ref={inputRef}
            id="seo-audit-url"
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={state.status === "error" || undefined}
            aria-errormessage={state.status === "error" ? "seo-audit-error" : undefined}
            className="h-13 w-full min-w-0 rounded-[2px] border border-control bg-paper-raised px-4 text-body text-ink transition-[border-color] duration-200 ease-out-quart placeholder:text-ink-muted hover:border-ink aria-invalid:border-signal-error sm:flex-1"
          />
          <Button type="submit" size="lg" arrow="right" disabled={running} className="w-full sm:w-auto">
            {running ? "Auditing…" : "Run the audit"}
          </Button>
        </div>
        <p id="seo-audit-hint" className="mt-3 text-small text-ink-muted">
          Up to {PAGES_PER_DAY} pages per website a day. We check each page without anything after a “?”, and show its report again for {SAVED_HOURS} hours.
        </p>
        {state.status === "error" ? (
          <p id="seo-audit-error" role="alert" className="mt-4 text-small font-medium text-signal-error">
            {state.message}
          </p>
        ) : null}
      </form>

      {running ? <AuditProgress key={state.runId} stage={state.stage} target={state.target} /> : null}

      {state.status === "done" && saved ? (
        <div className="mt-10 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between print:hidden">
          <p className="text-small text-ink-soft">
            {refusal ? <span role="alert">{refusal} This report was made {saved.ago}.</span> : <>Checked {saved.ago}. Changed something on the site since?</>}
          </p>
          {refusal ? null : (
            <Button type="button" variant="secondary" onClick={() => void run(targetRef.current, true)}>
              Check again
            </Button>
          )}
        </div>
      ) : null}

      <div ref={resultsRef} tabIndex={-1} className="outline-none" aria-live="polite" aria-busy={running}>
        {state.status === "running" && state.report ? <AuditReportView report={state.report} performance={state.performance} onRetry={() => void run(targetRef.current)} /> : null}
        {state.status === "done" ? <AuditReportView report={state.report} performance={state.performance} onRetry={() => void run(targetRef.current)} /> : null}
      </div>
    </div>
  );
}
