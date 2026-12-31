"use client";

import { useState, useTransition } from "react";
import { cancelInvite } from "../actions";

/** Asks once more in place, because the link stops working for good. */
export function CancelInvite({ projectId, inviteId, email }: { projectId: string; inviteId: string; email: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const cancel = () =>
    start(async () => {
      const result = await cancelInvite(projectId, inviteId).catch(() => ({ error: "We couldn't reach the server. Try again." }));
      setError(result.error ?? "");
    });

  if (!asking) {
    return (
      <button type="button" className="btn-secondary" aria-label={`Cancel the invite to ${email}`} onClick={() => setAsking(true)}>
        Cancel
      </button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-5" role="group" aria-label={`Cancel the invite to ${email}?`}>
      <button type="button" autoFocus className="btn-secondary" aria-disabled={pending || undefined} onClick={() => !pending && cancel()}>
        {pending ? "Cancelling…" : "Yes, cancel it"}
      </button>
      <button type="button" className="btn-secondary" onClick={() => setAsking(false)}>
        Keep it
      </button>
      <span role="alert" className="font-bold text-red-800">
        {error}
      </span>
    </span>
  );
}
