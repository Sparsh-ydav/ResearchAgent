"use client";

import { useActionState, useState } from "react";
import { createInvite, type InviteState } from "../actions";
import { FormStatus } from "@/components/form-status";

export function InviteForm({ projectId }: { projectId: string }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(createInvite.bind(null, projectId), {});
  const [copied, setCopied] = useState(false);

  return (
    <div className="space-y-4">
      <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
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
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Inviting…" : "Send invite"}
        </button>
      </form>
      <p id="invite-hint" className="text-sm text-slate-700">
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
            className="input font-mono text-xs"
            onFocus={(e) => e.currentTarget.select()}
            data-testid="invite-link"
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              await navigator.clipboard.writeText(state.link!);
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}
    </div>
  );
}
