"use client";

import { saveName, type NameState } from "./actions";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";

export function NameForm({ name }: { name: string }) {
  const { state, pending, formProps, buttonProps } = useKeptForm<NameState>(saveName, {});
  return (
    <form {...formProps} className="space-y-5">
      <div>
        <label htmlFor="display-name" className="label">
          Full name
        </label>
        <input
          id="display-name"
          name="name"
          defaultValue={name}
          maxLength={120}
          autoComplete="name"
          className="input mt-1"
          aria-invalid={state.error ? true : undefined}
          aria-describedby="name-hint name-status"
        />
        <p id="name-hint" className="mt-2 text-base">
          A change is recorded in each of your projects.
        </p>
      </div>
      <div id="name-status">
        <FormStatus error={state.error} success={state.saved ? "Name saved." : undefined} />
      </div>
      <button {...buttonProps}>{pending ? "Saving…" : "Save name"}</button>
    </form>
  );
}
