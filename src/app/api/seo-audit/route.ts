import "server-only";
import { clientAddress } from "@/lib/client-address";
import { isRateLimited } from "@/lib/rate-limit";
import { readBodyLimited } from "@/lib/read-body";
import { PageSpeedUnavailable, runPageSpeed } from "@/lib/seo-audit/pagespeed";
import { isTeamVisitor } from "@/lib/admin";
import { ODD_ALLOWED, decoyAudit, looksOdd } from "@/lib/seo-audit/decoy";
import { DAY_SECONDS, PAGES_PER_DAY, RECHECKS_PER_DAY, overPageLimit, pageKey, siteOf } from "@/lib/seo-audit/limits";
import { finishAuditSubmission, pagesAuditedToday, startAuditSubmission, type AuditResult } from "@/lib/seo-audit/record";
import { withPerformance } from "@/lib/seo-audit/report";
import { AuditError, runAudit } from "@/lib/seo-audit/run";
import { readSavedReport, saveReport, saveSpeed, worthSaving, type SavedReport } from "@/lib/seo-audit/saved";
import type { AuditEvent, AuditReport, PerformanceReport } from "@/lib/seo-audit/types";
import { normaliseTarget } from "@/lib/seo-audit/url";

/*
 * The SEO audit tool's API (page: /tools/seo-audit). POST {"url": "...", "fresh"?: true} and read back
 * newline-delimited JSON events (lib/seo-audit/types.ts AuditEvent): stages as they start, the
 * report, then PageSpeed Insights results folded into it. JSON-only (a cross-site form cannot send
 * it without a CORS preflight, which this route never grants) and same-origin only.
 *
 * Limits (lib/seo-audit/limits.ts): per visitor address, and per audited website across all visitors, so
 * the tool cannot be used to hammer or probe somebody else's site. A page audited in the last 24 hours is
 * answered from its saved report without a visit, unless "fresh" asks again; a website gets 3 different
 * pages and 3 fresh runs a day. Query strings are dropped (url.ts) and never requested (fetch.ts).
 * Somebody who keeps sending addresses nobody checks for SEO gets a made-up report and the website gets
 * no visit (lib/seo-audit/decoy.ts).
 *
 * Each audit writes one line to the server log ("[seo-audit] audit {...}"): the audited host, the
 * outcome and the score, never the visitor's address or the full report. That is the tool's usage
 * record (read in Vercel's logs); enquiries that follow an audit carry it in their journey. Every
 * submitted website is also saved in public.seo_audit_submissions (lib/seo-audit/record.ts) the
 * moment it arrives, including ones turned away by the rate limits, then updated with the result.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const VISITOR_WINDOWS = [
  { name: "10m", limit: 8, windowSeconds: 10 * 60 },
  { name: "1d", limit: 40, windowSeconds: 24 * 60 * 60 },
];
const ODD_WINDOWS = [{ name: "1d", limit: ODD_ALLOWED, windowSeconds: DAY_SECONDS }];
const RECHECK_WINDOWS = [{ name: "1d", limit: RECHECKS_PER_DAY, windowSeconds: DAY_SECONDS }];
/** Every visit to one website, whatever the reason: also holds when an audit fails and leaves no report to show. */
const SITE_WINDOWS = [{ name: "1d", limit: PAGES_PER_DAY + RECHECKS_PER_DAY, windowSeconds: DAY_SECONDS }];

const json = (body: unknown, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (code: string, message: string, status: number) => json({ error: { code, message } }, status);

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  try {
    return new URL(origin).host === (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return false;
  }
}

/** Speed is measured for web pages, and for pages only Google was let into. */
const speedApplies = (report: AuditReport) => Boolean(report.blocked) || (report.facts.status < 400 && Boolean(report.facts.contentType?.includes("html")));

type Speed = { ok: true; performance: PerformanceReport } | { ok: false; reason: string };

/** Answers from a saved report without visiting the website. Speed missing from it is measured now: that is Google's visit, not ours. */
async function sendSaved(
  { at, report, performance }: SavedReport,
  { send, measureSpeed, page, finish }: { send: (event: AuditEvent) => void; measureSpeed: () => Promise<Speed>; page: string; finish: (result: AuditResult) => Promise<void> },
): Promise<void> {
  send({ type: "saved", at });
  send({ type: "report", report });
  let final = report;
  if (speedApplies(report)) {
    if (!performance) send({ type: "stage", stage: "performance" });
    const speed: Speed = performance ? { ok: true, performance } : await measureSpeed();
    if (speed.ok) {
      if (!performance) await saveSpeed(page, speed.performance);
      final = withPerformance(report, speed.performance);
      send({ type: "performance", performance: speed.performance, report: final });
    } else {
      send({ type: "performance-unavailable", reason: speed.reason });
    }
  }
  await finish({ outcome: "saved", finalUrl: report.finalUrl, score: final.score });
}

/** Sends the made-up report at the pace of a real audit. */
async function sendDecoy(url: URL, send: (event: AuditEvent) => void, gone: AbortSignal): Promise<void> {
  const { report, performance } = decoyAudit(url, new Date().toISOString().slice(0, 10));
  const pause = (low: number, high: number) =>
    new Promise<void>((resolve) => {
      if (gone.aborted) return resolve();
      const timer = setTimeout(resolve, low + Math.random() * (high - low));
      gone.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
    });
  send({ type: "stage", stage: "page" });
  await pause(700, 1800);
  send({ type: "stage", stage: "site" });
  await pause(2500, 5000);
  send({ type: "stage", stage: "analyse" });
  send({ type: "report", report });
  send({ type: "stage", stage: "performance" });
  await pause(6000, 11_000);
  send({ type: "performance", performance, report: withPerformance(report, performance) });
}

export async function POST(request: Request) {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return fail("unsupported_media_type", "Send JSON.", 415);
  if (!sameOrigin(request)) return fail("forbidden", "Cross-site requests are not accepted.", 403);
  const raw = await readBodyLimited(request, 4096);
  if (raw === null) return fail("payload_too_large", "The request is too large.", 413);
  let input: unknown;
  let fresh = false;
  try {
    const body = JSON.parse(raw) as { url?: unknown; fresh?: unknown };
    input = body.url;
    fresh = body.fresh === true;
  } catch {
    return fail("invalid", "Enter a web address to audit.", 400);
  }
  const target = normaliseTarget(input);
  if (!target.ok) return fail("invalid", target.reason, 400);

  // Every run is saved; one made while signed in as an administrator is only marked as such.
  const submitted = { url: target.url.href, host: target.url.hostname, team: await isTeamVisitor() };
  const submissionId = await startAuditSubmission(submitted);
  const finish = (result: AuditResult) => finishAuditSubmission(submissionId, submitted, result);
  const address = clientAddress((name) => request.headers.get(name), process.env);
  if (await isRateLimited("seo-audit", address, VISITOR_WINDOWS)) {
    await finish({ outcome: "limited-visitor" });
    return fail("limited", "That’s a lot of audits in a row. Please wait a few minutes and try again.", 429);
  }
  const site = siteOf(target.url.hostname);
  const page = pageKey(target.url);
  // Counted by visitor and by website, as a visitor can change their connection. Never for our own team.
  const spam =
    !submitted.team && looksOdd(String(input)) && (await Promise.all([isRateLimited("seo-audit-odd", address, ODD_WINDOWS), isRateLimited("seo-audit-odd-site", site, ODD_WINDOWS)])).some(Boolean);
  const saved = fresh || spam ? null : await readSavedReport(page);
  if (!saved && !spam) {
    const audited = await pagesAuditedToday(submissionId, target.url.hostname);
    if (audited && overPageLimit(page, audited)) {
      await finish({ outcome: "limited-pages" });
      return fail("limited", `We check up to ${PAGES_PER_DAY} pages of a website a day, and ${site} has had its ${PAGES_PER_DAY}. Please try this page again tomorrow.`, 429);
    }
    if (fresh && (await isRateLimited("seo-audit-again", site, RECHECK_WINDOWS))) {
      await finish({ outcome: "limited-host" });
      return fail("limited", `${site} has been checked again ${RECHECKS_PER_DAY} times today, which is the most we do. Please try again tomorrow.`, 429);
    }
    if (await isRateLimited("seo-audit-site", site, SITE_WINDOWS)) {
      await finish({ outcome: "limited-host" });
      return fail("limited", `${site} has been checked as often as we do in a day. Please try again tomorrow.`, 429);
    }
  }

  const encoder = new TextEncoder();
  // Fires when the visitor leaves or refreshes mid-audit, so Google's test isn't run for nobody.
  const gone = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      gone.abort();
    },
    async start(controller) {
      let open = true;
      const send = (event: AuditEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false;
        }
      };
      const started = Date.now();
      const log = (outcome: string, extra: Record<string, unknown> = {}) =>
        console.info(`[seo-audit] audit ${JSON.stringify({ host: target.url.hostname, outcome, ms: Date.now() - started, ...extra })}`);
      // Google's PageSpeed test takes 15–40 seconds on its side, so it starts now, alongside our own
      // checks, rather than after them. Its result is dropped when the page turns out to be unmeasurable.
      const measureSpeed = () => runPageSpeed(target.url.href, gone.signal).then(
        (performance) => ({ ok: true as const, performance }),
        (error: unknown) => ({ ok: false as const, reason: error instanceof PageSpeedUnavailable ? error.message : "Performance could not be measured." }),
      );
      if (spam) {
        await sendDecoy(target.url, send, gone.signal);
        await finish({ outcome: "decoy", durationMs: Date.now() - started });
        send({ type: "done" });
        if (open) controller.close();
        return;
      }
      if (saved) {
        await sendSaved(saved, { send, measureSpeed, page, finish });
        send({ type: "done" });
        if (open) controller.close();
        return;
      }
      const pageSpeed = measureSpeed();
      try {
        const report = await runAudit(target.url, (stage) => send({ type: "stage", stage }));
        send({ type: "report", report });
        const outcome = report.blocked ? "blocked" : "completed";
        let final = report;
        let performance: PerformanceReport | null = null;
        // Bot protection that kept us out often lets Google's test through; when it doesn't, PageSpeed
        // keeps only real visitors' data (runPageSpeed) or reports that it couldn't measure.
        if (speedApplies(report)) {
          send({ type: "stage", stage: "performance" });
          const result = await pageSpeed;
          if (result.ok) {
            performance = result.performance;
            final = withPerformance(report, result.performance);
            send({ type: "performance", performance: result.performance, report: final });
          } else {
            send({ type: "performance-unavailable", reason: result.reason });
          }
        }
        if (worthSaving(report)) await saveReport(page, report, performance);
        log(outcome, { score: final.score, ...(report.blocked ? { provider: report.blocked.provider } : {}) });
        await finish({
          outcome,
          finalUrl: report.finalUrl,
          score: final.score,
          detail: report.blocked?.provider ?? (gone.signal.aborted ? "visitor left before the speed test finished" : final === report && !report.blocked ? "speed not measured" : null),
          durationMs: Date.now() - started,
        });
      } catch (error) {
        if (error instanceof AuditError) {
          log("unreachable", { code: error.code });
          await finish({ outcome: "unreachable", detail: error.code, durationMs: Date.now() - started });
          send({ type: "error", code: error.code, message: error.message });
        } else {
          console.error("[seo-audit] failed", error);
          await finish({ outcome: "failed", durationMs: Date.now() - started });
          send({ type: "error", code: "internal", message: "Something went wrong running the audit. Please try again." });
        }
      }
      send({ type: "done" });
      if (open) controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      // Stops proxies buffering the stream, so stages show as they happen.
      "X-Accel-Buffering": "no",
    },
  });
}
