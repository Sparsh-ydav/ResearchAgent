"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { unstable_rethrow } from "next/navigation";
import { useEarlySubmit } from "./use-early-submit";

type Failure = { error?: string };

/**
 * A form that sends itself to a server action and keeps what was typed. (React empties a form given
 * an `action`, also when the answer is an error.) After an answer, the keyboard goes to the first
 * field with a problem.
 */
export function useKeptForm<S extends Failure>(action: (previous: S, form: FormData) => Promise<S>, initial: S) {
  const form = useRef<HTMLFormElement>(null);
  const sent = useRef(false);
  const waits = useEarlySubmit(form);
  const [state, run, pending] = useActionState<S, FormData>(async (previous, data) => {
    try {
      return await action(previous, data);
    } catch (reason) {
      unstable_rethrow(reason); // a redirect
      return { ...previous, error: "We couldn't reach the server. Check your connection and try again." };
    }
  }, initial as Awaited<S>);

  useEffect(() => {
    if (sent.current && !pending) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [state, pending]);

  return {
    state,
    pending,
    form,
    formProps: {
      ...waits,
      ref: form,
      noValidate: true,
      onSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending) return;
        sent.current = true;
        const data = new FormData(event.currentTarget);
        startTransition(() => run(data));
      },
    },
    /** Not `disabled`, which would drop the keyboard's place. */
    buttonProps: { type: "submit" as const, "aria-disabled": pending || undefined, className: "btn-primary aria-disabled:cursor-wait aria-disabled:opacity-60" },
  };
}
