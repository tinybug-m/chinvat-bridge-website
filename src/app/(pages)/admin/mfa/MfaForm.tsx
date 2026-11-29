"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/atoms/SubmitButton";
import { verifyAdminMfa, type MfaResult } from "@/actions/mfa";

const initialState: MfaResult | null = null;

export function MfaForm({ factorId }: { factorId: string }) {
  const [state, formAction] = useActionState(verifyAdminMfa, initialState);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="factorId" value={factorId} />
      <div>
        <label htmlFor="code" className="mb-2 block text-small font-medium text-ink">
          Six-digit code
        </label>
        <input
          id="code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          className="h-12 w-full min-w-0 rounded-[2px] border border-control bg-paper-raised px-4 text-body text-ink transition-[border-color] duration-200 ease-out-quart hover:border-ink"
        />
      </div>
      <div aria-live="polite">
        {state ? <p className="border-l-2 border-signal-error pl-4 text-small text-ink">{state.message}</p> : null}
      </div>
      <SubmitButton size="lg" className="w-full" pendingLabel="Checking…">
        Verify
      </SubmitButton>
    </form>
  );
}
