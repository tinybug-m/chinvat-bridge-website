import { scoreLabel } from "@/lib/seo-audit/score";
import type { AuditReport } from "@/lib/seo-audit/types";

/** The report as plain text, for pasting into an email, ticket or chat. */
export function reportSummary(report: AuditReport, link: string): string {
  const issues = report.findings.filter((f) => f.severity === "fail" || f.severity === "warn");
  const lines = [
    `SEO audit: ${report.finalUrl}`,
    `Score: ${report.score}/100 (${scoreLabel(report.score)}), ${new Date(report.auditedAt).toLocaleDateString("en-GB", { dateStyle: "medium" })}`,
    "",
    ...report.categories.map((c) => `${c.label}: ${c.score ?? "not measured"}`),
    "",
    issues.length ? "To fix and improve:" : "No issues found.",
    ...issues.map((f) => `- [${f.severity === "fail" ? "Fix" : "Improve"}] ${f.title}${f.fix ? `. ${f.fix}` : ""}`),
    "",
    `Full report: ${link}`,
  ];
  return lines.join("\n");
}
