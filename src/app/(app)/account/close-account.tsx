"use client";

import { closeAccount, type CloseState } from "./actions";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";

export function CloseAccount() {
  const { state, pending, formProps, buttonProps } = useKeptForm<CloseState>(closeAccount, {});
  return (
    <form {...formProps} className="mt-6 max-w-[28rem] space-y-5">
      <div>
        <label htmlFor="close-confirm" className="label">
          Type the word “close” to confirm
        </label>
        <input
          id="close-confirm"
          name="confirm"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="input mt-1"
          aria-invalid={state.error ? true : undefined}
          aria-describedby="close-status"
        />
      </div>
      <div id="close-status">
        <FormStatus error={state.error} />
      </div>
      <button {...buttonProps}>{pending ? "Closing…" : "Close my account"}</button>
    </form>
  );
}
