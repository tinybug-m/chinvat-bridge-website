import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/portal/AdminShell";
import { Panel } from "@/components/portal/Panel";
import { StatusTag } from "@/components/portal/StatusTag";
import { ActionForm, DeleteButton, SubmitButton } from "@/components/portal/ActionForm";
import { AdminInput } from "@/components/portal/AdminFields";
import { adminFallbackPath, requireAdmin } from "@/lib/admin";
import { formatDate, formatDateTime, formatRelative } from "@/lib/portal/format";
import { grantAdmin, revokeAdmin } from "@/actions/admin";

export const metadata: Metadata = {
  title: "Team · Admin",
  robots: { index: false, follow: false },
};

export default async function AdminTeamPage() {
  const admin = await requireAdmin();
  if (!admin) redirect(await adminFallbackPath());
  const { supabase, user } = admin;

  const [{ data: admins, error }, { data: audit }] = await Promise.all([
    supabase.rpc("admin_list"),
    supabase.from("admin_audit").select("id, at, actor_email, action, target_email, via").order("at", { ascending: false }).limit(20),
  ]);
  if (error) throw new Error("Administrators could not be loaded.");
  const count = admins?.length ?? 0;

  return (
    <AdminShell admin={admin} title="Team">
      <div className="max-w-4xl space-y-6 lg:space-y-8">
        <Panel title="Administrators" meta={<span className="text-small text-ink-muted">{count} with access</span>}>
          <ul className="divide-y divide-line">
            {(admins ?? []).map((row) => {
              const me = row.user_id === user.id;
              return (
                <li key={row.user_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
                  <div className="min-w-0">
                    <p className="text-small font-medium break-all text-ink">
                      {row.email}
                      {me ? <span className="font-normal text-ink-muted"> (you)</span> : null}
                    </p>
                    <p className="text-small text-ink-muted">
                      Since {formatDate(row.added_at)} · last signed in {row.last_sign_in_at ? formatRelative(row.last_sign_in_at) : "never"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusTag tone={row.has_mfa ? "done" : "review"}>{row.has_mfa ? "Authenticator set up" : "Authenticator pending"}</StatusTag>
                    {!me && count > 1 ? (
                      <ActionForm action={revokeAdmin} hidden={{ userId: row.user_id }} confirm={`Remove ${row.email} as an administrator? They lose admin access immediately.`}>
                        <DeleteButton label={`Remove ${row.email}`}>Remove</DeleteButton>
                      </ActionForm>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Add an administrator">
          <ActionForm action={grantAdmin} resetOnSuccess className="space-y-4 px-5 py-5 sm:px-6">
            <p className="max-w-[40rem] text-small text-pretty text-ink-soft">
              They need an account first: ask them to sign in once at /login with this address. They&rsquo;ll be asked to
              set up an authenticator app the first time they open the admin area.
            </p>
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto]">
              <AdminInput label="Email address" name="email" type="email" required maxLength={254} autoComplete="off" />
              <SubmitButton pendingLabel="Adding…">Add administrator</SubmitButton>
            </div>
          </ActionForm>
        </Panel>

        <Panel title="Recent changes">
          {!audit || audit.length === 0 ? (
            <p className="px-5 py-6 text-small text-ink-muted sm:px-6">No changes recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {audit.map((entry) => (
                <li key={entry.id} className="px-5 py-3 text-small text-ink-soft sm:px-6">
                  <span className="text-ink">{entry.target_email ?? "An account"}</span>{" "}
                  {entry.action === "grant" ? "added" : "removed"} by {entry.via === "cli" ? "the command line" : (entry.actor_email ?? "an administrator")} ·{" "}
                  <time dateTime={entry.at} className="text-ink-muted">
                    {formatDateTime(entry.at)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </AdminShell>
  );
}
