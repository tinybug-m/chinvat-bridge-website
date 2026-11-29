"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/system/Button";
import type { ActionResult } from "@/lib/portal/action-result";
import { cn } from "@/lib/utils";

type FormAction = (prev: ActionResult, formData: FormData) => Promise<ActionResult>;

interface ActionFormProps {
  action: FormAction;
  /** Hidden fields (ids) sent with the form. */
  hidden?: Record<string, string>;
  className?: string;
  /** Clears the fields after a successful submit (new messages, notes, records). */
  resetOnSuccess?: boolean;
  /** Runs after a successful submit (and after the reset). */
  onSuccess?: (form: HTMLFormElement) => void;
  /** Asks before submitting (destructive actions). */
  confirm?: string;
  children: ReactNode;
}

/**
 * A Server Action form with its own status line: pending state on the submit button, the action's
 * success or error message announced politely, and optional reset/confirm. Works without
 * JavaScript too (the action still runs; the page re-renders with the result).
 */
export function ActionForm({ action, hidden, className, resetOnSuccess, onSuccess, confirm, children }: ActionFormProps) {
  const [state, formAction] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.status !== "success" || !formRef.current) return;
    if (resetOnSuccess) formRef.current.reset();
    onSuccess?.(formRef.current);
    // Only a new result should trigger this, not a new callback identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className={className}
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {hidden ? Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />) : null}
      {children}
      <FormStatus state={state} />
    </form>
  );
}

/** The form's result line. Always rendered, so screen readers hear changes. */
export function FormStatus({ state }: { state: ActionResult }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        "text-small empty:hidden",
        state?.status === "error" ? "text-signal-error" : "text-ink-soft",
      )}
    >
      {state?.message ?? ""}
    </p>
  );
}

/** A submit button that shows the form is working and can't be pressed twice. */
export function SubmitButton({
  children,
  pendingLabel = "Saving…",
  variant = "primary",
  className,
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "secondary";
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={pending} aria-disabled={pending} className={className}>
      {pending ? pendingLabel : children}
    </Button>
  );
}

/** A destructive text button; pair with ActionForm's `confirm`. */
export function DeleteButton({ children = "Delete", label }: { children?: ReactNode; label?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={label}
      className="inline-flex min-h-11 items-center px-2 text-small font-medium text-signal-error underline decoration-signal-error/35 underline-offset-[0.22em] hover:decoration-signal-error disabled:opacity-50"
    >
      {pending ? "Deleting…" : children}
    </button>
  );
}
