import { isScored, listTitles, verdict } from "@/lib/seo-audit/score";
import type { AuditReport } from "@/lib/seo-audit/types";

/** The report as plain text, for pasting into an email, ticket or chat. */
export function reportSummary(report: AuditReport, link: string): string {
  const issues = report.findings.filter((f) => f.severity === "fail" || f.severity === "warn");
  const unverified = report.findings.filter((f) => f.severity === "unverified");
  const result = verdict(report);
  const date = new Date(report.auditedAt).toLocaleDateString("en-GB", { dateStyle: "medium" });
  const lines = [
    `SEO audit: ${report.finalUrl}`,
    report.blocked
      ? `${report.score === null ? "Partial check, no score" : `Partial score: ${report.score}/100`}: ${report.blocked.kind === "disallowed" ? "robots.txt asks our checker not to read the page" : report.blocked.kind === "unavailable" ? "the server was temporarily unavailable" : `${report.blocked.provider ? `${report.blocked.provider}'s bot protection` : "bot protection"} answered instead of the page`}${report.blocked.status ? ` (HTTP ${report.blocked.status})` : ""}, ${date}`
      : report.score === null
        ? `No score, ${date}`
        : `Score: ${report.score}/100 (${result.label}), ${date}`,
    ...(!report.blocked && result.note ? [result.note] : []),
    ...(report.score !== null && report.capped ? [`Capped at ${report.capped.limit}: ${report.capped.reason}${report.capped.causes.length ? ` Found: ${listTitles(report.capped.causes)}.` : ""}`] : []),
    "",
    ...(report.score === null ? [] : report.categories.filter((c) => isScored(c.key) && (!report.blocked || c.score !== null)).map((c) => `${c.label}: ${c.score ?? "not measured"}`)),
    "",
    issues.length ? "Problems and recommendations:" : unverified.length ? "No issues found in what we checked." : "No issues found.",
    ...issues.map((f) => `- [${f.severity === "fail" ? "Problem" : "Improve"}] ${f.title}${f.fix ? `. ${f.fix}` : ""}`),
    ...(unverified.length ? ["", "Not checked:", ...unverified.map((f) => `- ${f.title}`)] : []),
    "",
    `Full report: ${link}`,
  ];
  return lines.join("\n");
}
