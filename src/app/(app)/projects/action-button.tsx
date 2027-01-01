"use client";

import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";
import type { Outcome } from "./actions";

/** One button that does something at once, such as restoring a project. Says so if it fails. */
export function ActionButton({ action, label, children, pendingText, className = "btn-secondary" }: { action(): Promise<Outcome>; label?: string; children: string; pendingText: string; className?: string }) {
  const { state, pending, formProps, buttonProps } = useKeptForm<Outcome>(() => action(), {});
  return (
    <form {...formProps} className="inline-block">
      <button {...buttonProps} className={`${className} aria-disabled:cursor-wait aria-disabled:opacity-60`} aria-label={label}>
        {pending ? pendingText : children}
      </button>
      <FormStatus error={state.error} />
    </form>
  );
}
