import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { SAVED_HOURS } from "./limits";
import type { AuditReport, PerformanceReport } from "./types";

/*
 * Finished reports, kept for SAVED_HOURS in public.seo_audit_reports (migration 20261231120000) so the
 * same page is not visited again for every visitor. The report is stored as it was before Google's
 * speed data, with that data beside it, so missing speed can be measured later without another visit.
 * Never throws: without the database the audit simply runs.
 */

export interface SavedReport {
  at: string;
  report: AuditReport;
  performance: PerformanceReport | null;
}

const oldest = () => new Date(Date.now() - SAVED_HOURS * 3_600_000).toISOString();

export async function readSavedReport(page: string): Promise<SavedReport | null> {
  try {
    const { data, error } = await createAdminClient().from("seo_audit_reports").select("report, performance, created_at").eq("page", page).gt("created_at", oldest()).maybeSingle();
    if (error) throw error;
    return data ? { at: data.created_at, report: data.report as unknown as AuditReport, performance: data.performance as unknown as PerformanceReport | null } : null;
  } catch (error) {
    console.error("[seo-audit] could not read a saved report", error);
    return null;
  }
}

/** A busy or failing server says nothing lasting about the page, so its report is not shown to the next visitor. */
export const worthSaving = (report: AuditReport): boolean =>
  report.blocked ? report.blocked.kind !== "rate-limited" && report.blocked.kind !== "unavailable" : report.facts.status < 500;

export async function saveReport(page: string, report: AuditReport, performance: PerformanceReport | null): Promise<void> {
  try {
    const table = () => createAdminClient().from("seo_audit_reports");
    const { error } = await table().upsert({ page, report: report as unknown as Json, performance: performance as unknown as Json, created_at: new Date().toISOString() }, { onConflict: "page" });
    if (error) throw error;
    await table().delete().lt("created_at", oldest());
  } catch (error) {
    console.error("[seo-audit] could not save a report", error);
  }
}

/** Adds speed data measured after the report was saved; the report keeps its age. */
export async function saveSpeed(page: string, performance: PerformanceReport): Promise<void> {
  try {
    const { error } = await createAdminClient().from("seo_audit_reports").update({ performance: performance as unknown as Json }).eq("page", page);
    if (error) throw error;
  } catch (error) {
    console.error("[seo-audit] could not save speed data", error);
  }
}
