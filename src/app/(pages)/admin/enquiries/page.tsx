import type { Metadata } from "next";
import { needLabel } from "@/components/home/contact/brief";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/portal/AdminShell";
import { StatusTag } from "@/components/portal/StatusTag";
import { ActionForm, SubmitButton } from "@/components/portal/ActionForm";
import { AdminSelect, AdminTextarea, RECORD_CARD } from "@/components/portal/AdminFields";
import { adminFallbackPath, requireAdmin } from "@/lib/admin";
import { ENQUIRY_STATUSES, ENQUIRY_STATUS_LABELS, formatDateTime, type EnquiryStatus } from "@/lib/portal/format";
import { updateEnquiry } from "@/actions/admin";
import { isPossibleSpam } from "@/lib/enquiry-journey";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Enquiries · Admin",
  robots: { index: false, follow: false },
};

const LINK = "text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700";
const OPEN: readonly string[] = ["new", "contacted", "qualified"];

export default async function AdminEnquiriesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const admin = await requireAdmin();
  if (!admin) redirect(await adminFallbackPath());
  const { supabase } = admin;
  const { status: rawStatus } = await searchParams;
  const filter = rawStatus === "all" || (ENQUIRY_STATUSES as readonly string[]).includes(rawStatus ?? "") ? rawStatus! : "open";

  let query = supabase.from("enquiries").select("*").order("created_at", { ascending: false }).limit(300);
  if (filter === "open") query = query.in("status", [...OPEN]);
  else if (filter !== "all") query = query.eq("status", filter);
  const { data: enquiries, error } = await query;
  if (error) throw new Error("Enquiries could not be loaded.");

  const filters = [
    { value: "open", label: "Open" },
    ...ENQUIRY_STATUSES.map((value) => ({ value, label: ENQUIRY_STATUS_LABELS[value] })),
    { value: "all", label: "All" },
  ];

  return (
    <AdminShell admin={admin} title="Enquiries">
      <nav aria-label="Filter enquiries" className="mb-6 flex flex-wrap gap-2">
        {filters.map((item) => (
          <Link
            key={item.value}
            href={item.value === "open" ? "/admin/enquiries" : `/admin/enquiries?status=${item.value}`}
            aria-current={item.value === filter ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center rounded-[2px] border px-3 text-small font-medium transition-colors",
              item.value === filter ? "border-ink bg-ink text-paper" : "border-line-strong text-ink-soft hover:border-ink hover:text-ink",
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {!enquiries || enquiries.length === 0 ? (
        <p className="text-small text-ink-muted">
          {filter === "open" ? "No open enquiries. New contact-form messages appear here." : "Nothing here."}
        </p>
      ) : (
        <ol className="max-w-5xl space-y-4">
          {enquiries.map((enquiry) => (
            <li key={enquiry.id} id={`enquiry-${enquiry.id}`} className={cn(RECORD_CARD, "scroll-mt-28 bg-paper-raised")}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-body font-medium text-ink">
                    {enquiry.name}
                    {enquiry.company ? <span className="text-ink-soft">, {enquiry.company}</span> : null}
                  </h2>
                  <p className="text-small text-ink-muted">
                    <a href={`mailto:${enquiry.email}?subject=${encodeURIComponent("Your enquiry to Chinvat Bridge")}`} className={LINK}>
                      {enquiry.email}
                    </a>{" "}
                    · {needLabel(enquiry.need ?? "") || "General"} · {formatDateTime(enquiry.created_at)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {isPossibleSpam(enquiry.journey) ? (
                    <StatusTag tone="review">Possible spam</StatusTag>
                  ) : !enquiry.email_delivered ? (
                    <StatusTag tone="review">Email not delivered</StatusTag>
                  ) : null}
                  <StatusTag tone={enquiry.status === "new" ? "active" : enquiry.status === "won" ? "done" : "waiting"}>
                    {ENQUIRY_STATUS_LABELS[enquiry.status as EnquiryStatus] ?? enquiry.status}
                  </StatusTag>
                </div>
              </div>
              <p className="text-small whitespace-pre-line text-pretty break-words text-ink-soft">{enquiry.message}</p>
              {enquiry.journey ? (
                <details className="text-small text-ink-muted">
                  <summary className="cursor-pointer">How they found us</summary>
                  <p className="mt-1 whitespace-pre-line">{enquiry.journey}</p>
                </details>
              ) : null}
              <ActionForm action={updateEnquiry} hidden={{ id: enquiry.id }} className="grid grid-cols-1 items-end gap-3 border-t border-line pt-4 sm:grid-cols-[12rem_1fr_auto]">
                <AdminSelect label="Stage" name="status" defaultValue={enquiry.status}>
                  {ENQUIRY_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {ENQUIRY_STATUS_LABELS[value]}
                    </option>
                  ))}
                </AdminSelect>
                <AdminTextarea label="Notes" name="notes" rows={1} defaultValue={enquiry.notes ?? ""} maxLength={5000} />
                <SubmitButton variant="secondary">Save</SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ol>
      )}
    </AdminShell>
  );
}
