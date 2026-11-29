"use client";

import { useId } from "react";
import type { ActionResult } from "@/lib/portal/action-result";
import { ActionForm, SubmitButton } from "./ActionForm";

const CONTROL =
  "w-full min-w-0 rounded-[2px] border border-control bg-paper-raised px-3 py-2.5 text-body text-ink transition-[border-color] duration-200 ease-out-quart placeholder:text-ink-muted hover:border-ink";

/** A message box with a send button; clears after sending. Ctrl/⌘+Enter sends. */
export function MessageComposer({
  action,
  label,
  submitLabel,
  defaultValue,
  hidden,
  notifyOption,
}: {
  action: (prev: ActionResult, formData: FormData) => Promise<ActionResult>;
  label: string;
  submitLabel: string;
  defaultValue?: string;
  hidden?: Record<string, string>;
  /** Shows an "email the client" checkbox (admin replies). */
  notifyOption?: boolean;
}) {
  const id = useId();
  return (
    <ActionForm
      action={action}
      hidden={hidden}
      resetOnSuccess
      // A pre-filled request (e.g. a call) is sent once; afterwards the box starts empty.
      onSuccess={(form) => {
        const box = form.elements.namedItem("body");
        if (box instanceof HTMLTextAreaElement) box.value = "";
      }}
      className="space-y-3"
    >
      <label htmlFor={id} className="block text-small font-medium text-ink">
        {label}
      </label>
      <textarea
        id={id}
        name="body"
        required
        maxLength={5000}
        rows={5}
        defaultValue={defaultValue}
        className={CONTROL}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {notifyOption ? (
          <label className="inline-flex min-h-11 items-center gap-2 text-small text-ink-soft">
            <input type="checkbox" name="notify" defaultChecked className="size-4 accent-ink" />
            Email the client that there&rsquo;s a reply
          </label>
        ) : (
          <span className="text-small text-ink-muted">Ctrl + Enter to send</span>
        )}
        <SubmitButton pendingLabel="Sending…">{submitLabel}</SubmitButton>
      </div>
    </ActionForm>
  );
}
