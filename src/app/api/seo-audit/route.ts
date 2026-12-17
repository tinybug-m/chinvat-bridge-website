import "server-only";
import { clientAddress } from "@/lib/client-address";
import { isRateLimited } from "@/lib/rate-limit";
import { readBodyLimited } from "@/lib/read-body";
import { PageSpeedUnavailable, runPageSpeed } from "@/lib/seo-audit/pagespeed";
import { isTeamVisitor } from "@/lib/admin";
import { finishAuditSubmission, startAuditSubmission, type AuditResult } from "@/lib/seo-audit/record";
import { withPerformance } from "@/lib/seo-audit/report";
import { AuditError, runAudit } from "@/lib/seo-audit/run";
import type { AuditEvent } from "@/lib/seo-audit/types";
import { normaliseTarget } from "@/lib/seo-audit/url";

/*
 * The SEO audit tool's API (page: /tools/seo-audit). POST {"url": "..."} and read back
 * newline-delimited JSON events (lib/seo-audit/types.ts AuditEvent): stages as they start, the
 * report, then PageSpeed Insights results folded into it. JSON-only (a cross-site form cannot send
 * it without a CORS preflight, which this route never grants) and same-origin only.
 *
 * Limits: per visitor address, and per audited host across all visitors, so the tool cannot be used
 * to hammer somebody else's site.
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
const HOST_WINDOWS = [{ name: "1h", limit: 30, windowSeconds: 60 * 60 }];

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

export async function POST(request: Request) {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return fail("unsupported_media_type", "Send JSON.", 415);
  if (!sameOrigin(request)) return fail("forbidden", "Cross-site requests are not accepted.", 403);
  const raw = await readBodyLimited(request, 4096);
  if (raw === null) return fail("payload_too_large", "The request is too large.", 413);
  let input: unknown;
  try {
    input = (JSON.parse(raw) as { url?: unknown }).url;
  } catch {
    return fail("invalid", "Enter a web address to audit.", 400);
  }
  const target = normaliseTarget(input);
  if (!target.ok) return fail("invalid", target.reason, 400);

  const submitted = { url: target.url.href, host: target.url.hostname };
  // The team's own test runs stay out of the record (/admin/audits lists real visitors only).
  const fromTeam = await isTeamVisitor();
  const submissionId = fromTeam ? null : await startAuditSubmission(submitted);
  const finish = (result: AuditResult) => (fromTeam ? Promise.resolve() : finishAuditSubmission(submissionId, submitted, result));
  const address = clientAddress((name) => request.headers.get(name), process.env);
  if (await isRateLimited("seo-audit", address, VISITOR_WINDOWS)) {
    await finish({ outcome: "limited-visitor" });
    return fail("limited", "That’s a lot of audits in a row. Please wait a few minutes and try again.", 429);
  }
  const host = target.url.hostname.replace(/^www\./, "");
  if (await isRateLimited("seo-audit-host", host, HOST_WINDOWS)) {
    await finish({ outcome: "limited-host" });
    return fail("limited", "This site has been audited many times in the last hour. Please try again later.", 429);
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
      const pageSpeed = runPageSpeed(target.url.href, gone.signal).then(
        (performance) => ({ ok: true as const, performance }),
        (error: unknown) => ({ ok: false as const, reason: error instanceof PageSpeedUnavailable ? error.message : "Performance could not be measured." }),
      );
      try {
        const report = await runAudit(target.url, (stage) => send({ type: "stage", stage }));
        send({ type: "report", report });
        const outcome = report.blocked ? "blocked" : "completed";
        let final = report;
        // Bot protection that kept us out often lets Google's test through; when it doesn't, PageSpeed
        // keeps only real visitors' data (runPageSpeed) or reports that it couldn't measure.
        if (report.blocked || (report.facts.status < 400 && report.facts.contentType?.includes("html"))) {
          send({ type: "stage", stage: "performance" });
          const result = await pageSpeed;
          if (result.ok) {
            final = withPerformance(report, result.performance);
            send({ type: "performance", performance: result.performance, report: final });
          } else {
            send({ type: "performance-unavailable", reason: result.reason });
          }
        }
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
