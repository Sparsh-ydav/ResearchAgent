"use client";

import { useActionState } from "react";
import { acceptInvite, type AcceptState } from "./actions";
import { FormStatus } from "@/components/form-status";

export function AcceptButton({ token }: { token: string }) {
  const [state, action, pending] = useActionState<AcceptState>(acceptInvite.bind(null, token), {});
  return (
    <form action={action} className="space-y-3">
      <FormStatus error={state.error} />
      <button type="submit" className="btn-primary" aria-disabled={pending || undefined}>
        {pending ? "Joining…" : "Accept invitation"}
      </button>
    </form>
  );
}
