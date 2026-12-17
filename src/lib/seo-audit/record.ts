import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/*
 * Saves each website submitted to the SEO audit tool in public.seo_audit_submissions (migrations
 * 20261214120000, 20261214130000). The row is written the moment a valid address arrives (outcome
 * "started"), before rate limits or the audit itself, and updated with the result afterwards, so a
 * run that is cut off still leaves the website on record. Never throws: a database problem must
 * not break somebody's audit.
 */

export type AuditOutcome = "completed" | "blocked" | "unreachable" | "failed" | "limited-visitor" | "limited-host";

export interface AuditSubmission {
  url: string;
  host: string;
  /** Made while signed in as an administrator: saved like any other, with its detail marked. */
  team: boolean;
}

export interface AuditResult {
  outcome: AuditOutcome;
  finalUrl?: string | null;
  score?: number | null;
  detail?: string | null;
  durationMs?: number | null;
}

/** Starts the detail of a run made by a signed-in administrator; /admin/audits labels those runs. */
export const TEAM_RUN = "signed-in admin";

const detailFor = (submission: AuditSubmission, detail?: string | null) =>
  [submission.team ? TEAM_RUN : null, detail].filter(Boolean).join(" · ").slice(0, 200) || null;

const resultColumns = (submission: AuditSubmission, result: AuditResult) => ({
  outcome: result.outcome,
  final_url: result.finalUrl?.slice(0, 2048) ?? null,
  score: typeof result.score === "number" ? Math.round(result.score) : null,
  detail: detailFor(submission, result.detail),
  duration_ms: result.durationMs ?? null,
});

const fail = (what: string, submission: AuditSubmission, error: unknown) =>
  // The log line still carries the URL, so the submission is not lost outright.
  console.error(`[seo-audit] could not ${what} submission ${JSON.stringify({ url: submission.url })}`, error);

/** Saves the submission as "started"; returns its row id, or null when the database could not be reached. */
export async function startAuditSubmission(submission: AuditSubmission): Promise<number | null> {
  try {
    const { data, error } = await createAdminClient()
      .from("seo_audit_submissions")
      .insert({ url: submission.url.slice(0, 2048), host: submission.host.slice(0, 255), outcome: "started", detail: detailFor(submission) })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  } catch (error) {
    fail("save", submission, error);
    return null;
  }
}

/** Records the result on the started row, or saves the whole submission when starting it failed. */
export async function finishAuditSubmission(id: number | null, submission: AuditSubmission, result: AuditResult): Promise<void> {
  try {
    const table = createAdminClient().from("seo_audit_submissions");
    const { error } =
      id === null
        ? await table.insert({ url: submission.url.slice(0, 2048), host: submission.host.slice(0, 255), ...resultColumns(submission, result) })
        : await table.update(resultColumns(submission, result)).eq("id", id);
    if (error) throw error;
  } catch (error) {
    fail("update", submission, error);
  }
}
