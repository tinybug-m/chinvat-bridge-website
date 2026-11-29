import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SiteShell } from "@/components/templates/SiteShell";
import { Container } from "@/components/system/Container";
import { PageHeader } from "@/components/system/PageHeader";
import { createClient } from "@/lib/supabase/server";
import { hasProvenInbox } from "@/lib/auth-flags";
import { isListedAdmin } from "@/lib/admin";
import { MfaForm } from "./MfaForm";
import { EnrolFlow } from "./EnrolFlow";

export const metadata: Metadata = {
  title: "Admin verification",
  robots: { index: false, follow: false },
};

export default async function AdminMfaPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !hasProvenInbox(user) || !(await isListedAdmin(user.id))) redirect("/login");

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") redirect("/admin");

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = (factors?.all ?? []).filter((f) => f.factor_type === "totp");
  const verified = totp.find((f) => f.status === "verified");

  if (verified) {
    return (
      <Shell lede="Enter the six-digit code from your authenticator app to continue.">
        <MfaForm factorId={verified.id} />
      </Shell>
    );
  }

  return (
    <Shell lede="Two-factor sign-in is required for admin access. Set up an authenticator app (any TOTP app works), then enter the six-digit code it shows.">
      <EnrolFlow />
    </Shell>
  );
}

function Shell({ lede, children }: { lede: string; children?: React.ReactNode }) {
  return (
    <SiteShell>
      <PageHeader kicker="Internal" title="Verify it’s you" lede={lede} compact />
      <Container className="pt-10 pb-section lg:pt-14">
        {children ? (
          <div className="w-full max-w-[28rem] rounded-[2px] border border-line bg-paper-raised p-6 sm:p-8">{children}</div>
        ) : null}
      </Container>
    </SiteShell>
  );
}
