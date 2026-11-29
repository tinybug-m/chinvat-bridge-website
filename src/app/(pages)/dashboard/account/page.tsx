import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/portal/Panel";
import { AdminInput } from "@/components/portal/AdminFields";
import { ActionForm, SubmitButton } from "@/components/portal/ActionForm";
import { Button } from "@/components/system/Button";
import { requireCustomer } from "@/lib/portal/server";
import { formatDate } from "@/lib/portal/format";
import { signOutEverywhere, updateClientProfile } from "@/actions/portal";
import { signOut } from "@/actions/auth";

export const metadata: Metadata = {
  title: "Account · Client Portal",
  robots: { index: false, follow: false },
};

const LINK = "text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] hover:decoration-cobalt-700";

export default async function AccountPage() {
  const { customer } = await requireCustomer();

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="font-display text-heading font-medium text-ink">Account</h1>

      <Panel title="Your details" footer={<span>Client since {formatDate(customer.created_at)}</span>}>
        <ActionForm action={updateClientProfile} className="space-y-4 px-5 py-5 sm:px-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <AdminInput label="Your name" name="fullName" defaultValue={customer.full_name ?? ""} autoComplete="name" maxLength={120} />
            <AdminInput label="Company" name="companyName" defaultValue={customer.company_name ?? ""} autoComplete="organization" maxLength={160} />
            <AdminInput label="Phone" name="phone" type="tel" defaultValue={customer.phone ?? ""} autoComplete="tel" maxLength={40} />
            <AdminInput label="Website" name="website" defaultValue={customer.website ?? ""} placeholder="example.com" autoComplete="url" maxLength={255} />
          </div>
          <SubmitButton>Save details</SubmitButton>
        </ActionForm>
      </Panel>

      <Panel title="Sign-in">
        <div className="space-y-4 px-5 py-5 sm:px-6">
          <div>
            <p className="text-small text-ink-muted">Email address</p>
            <p className="mt-1 text-body font-medium break-all text-ink">{customer.email}</p>
            <p className="mt-2 max-w-[40rem] text-small text-pretty text-ink-soft">
              You sign in with a secure link sent to this address (or with Google, if it&rsquo;s a Google account). To
              change it, <Link href="/dashboard/messages" className={LINK}>send us a message</Link> &mdash; it&rsquo;s
              also the address your invoices go to.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
            <form action={signOut}>
              <Button type="submit" variant="secondary">
                Sign out
              </Button>
            </form>
            <form action={signOutEverywhere}>
              <Button type="submit" variant="secondary">
                Sign out on all devices
              </Button>
            </form>
          </div>
        </div>
      </Panel>

      <Panel title="Your data">
        <p className="px-5 py-5 text-small text-pretty text-ink-soft sm:px-6">
          You can ask for a copy of the information we hold about you, or for it to be deleted, at any time.{" "}
          <Link href="/privacy" className={LINK}>
            Read our privacy policy
          </Link>{" "}
          or <Link href="/dashboard/messages" className={LINK}>message us</Link>.
        </p>
      </Panel>
    </div>
  );
}
