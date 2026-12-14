import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/*
 * Saves each website submitted to the SEO audit tool in public.seo_audit_submissions (migration
 * 20261214120000). Never throws: a database problem must not break somebody's audit.
 */

export interface AuditSubmission {
  url: string;
  host: string;
  outcome: "completed" | "blocked" | "unreachable" | "failed" | "limited-visitor" | "limited-host";
  finalUrl?: string | null;
  score?: number | null;
  detail?: string | null;
  durationMs?: number | null;
}

export async function recordAuditSubmission(entry: AuditSubmission): Promise<void> {
  try {
    const { error } = await createAdminClient()
      .from("seo_audit_submissions")
      .insert({
        url: entry.url.slice(0, 2048),
        host: entry.host.slice(0, 255),
        outcome: entry.outcome,
        final_url: entry.finalUrl?.slice(0, 2048) ?? null,
        score: typeof entry.score === "number" ? Math.round(entry.score) : null,
        detail: entry.detail?.slice(0, 200) ?? null,
        duration_ms: entry.durationMs ?? null,
      });
    if (error) throw error;
  } catch (error) {
    // The log line still carries the URL, so the submission is not lost outright.
    console.error(`[seo-audit] could not save submission ${JSON.stringify({ url: entry.url, outcome: entry.outcome })}`, error);
  }
}
