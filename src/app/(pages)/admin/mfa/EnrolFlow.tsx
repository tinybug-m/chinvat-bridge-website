"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/atoms/SubmitButton";
import { startAdminEnrolment, type EnrolResult } from "@/actions/mfa";
import { MfaForm } from "./MfaForm";

async function start(): Promise<EnrolResult> {
  return startAdminEnrolment();
}

export function EnrolFlow() {
  const [state, formAction] = useActionState<EnrolResult | null>(start, null);

  if (state?.enrolment) {
    const { factorId, qrCode, secret } = state.enrolment;
    return (
      <div>
        <div className="mb-6 flex flex-col items-start gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- Supabase returns an SVG data URI */}
          <img src={qrCode} alt="QR code for your authenticator app" width={192} height={192} className="bg-white" />
          <p className="text-small text-ink-muted">
            Can’t scan it? Enter this key manually: <code className="break-all text-ink">{secret}</code>
          </p>
        </div>
        <MfaForm factorId={factorId} />
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-5">
      <div aria-live="polite">
        {state?.message ? <p className="border-l-2 border-signal-error pl-4 text-small text-ink">{state.message}</p> : null}
      </div>
      <SubmitButton size="lg" className="w-full" pendingLabel="Starting…">
        Set up authenticator app
      </SubmitButton>
    </form>
  );
}
