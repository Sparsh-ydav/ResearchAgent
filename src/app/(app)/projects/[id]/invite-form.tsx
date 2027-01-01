"use client";

import { useEffect, useState } from "react";
import { createInvite, type InviteState } from "../actions";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";

export function InviteForm({ projectId }: { projectId: string }) {
  const { state, pending, form, formProps, buttonProps } = useKeptForm<InviteState>(createInvite.bind(null, projectId), {});
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (state.link) form.current?.reset(); // ready for the next address
  }, [state.link, form]);

  return (
    <div className="space-y-6">
      <form {...formProps} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="invite-email" className="label">
            Student&apos;s email
          </label>
          <input
            id="invite-email"
            name="email"
            type="email"
            autoComplete="off"
            required
            className="input mt-1"
            aria-invalid={state.error ? true : undefined}
            aria-describedby="invite-hint"
          />
        </div>
        <button {...buttonProps}>{pending ? "Inviting…" : "Send invite"}</button>
      </form>
      <p id="invite-hint" className="text-base">
        The link works once, only for this email address, and expires in 7 days.
      </p>

      <FormStatus
        error={state.error}
        success={
          state.link
            ? state.emailed
              ? `Invite emailed to ${state.email}. You can also share the link below.`
              : state.emailSkipped
                ? `Invite created for ${state.email}. Share the link below.`
                : `Invite created for ${state.email}, but the email couldn't be sent. Share the link below.`
            : undefined
        }
      />

      {state.link && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="invite-link" className="sr-only">
            Invite link
          </label>
          <input
            id="invite-link"
            readOnly
            value={state.link}
            className="input"
            onFocus={(e) => e.currentTarget.select()}
            data-testid="invite-link"
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              await navigator.clipboard.writeText(state.link!);
              setCopied(state.link!);
            }}
          >
            {copied === state.link ? "Copied" : "Copy link"}
          </button>
        </div>
      )}
    </div>
  );
}
