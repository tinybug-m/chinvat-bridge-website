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
}

export interface AuditResult {
  outcome: AuditOutcome;
  finalUrl?: string | null;
  score?: number | null;
  detail?: string | null;
  durationMs?: number | null;
}

const resultColumns = (result: AuditResult) => ({
  outcome: result.outcome,
  final_url: result.finalUrl?.slice(0, 2048) ?? null,
  score: typeof result.score === "number" ? Math.round(result.score) : null,
  detail: result.detail?.slice(0, 200) ?? null,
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
      .insert({ url: submission.url.slice(0, 2048), host: submission.host.slice(0, 255), outcome: "started" })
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
        ? await table.insert({ url: submission.url.slice(0, 2048), host: submission.host.slice(0, 255), ...resultColumns(result) })
        : await table.update(resultColumns(result)).eq("id", id);
    if (error) throw error;
  } catch (error) {
    fail("update", submission, error);
  }
}
