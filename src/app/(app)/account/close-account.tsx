"use client";

import { useEffect, useRef } from "react";
import { closeAccount, type CloseState } from "./actions";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";

export function CloseAccount() {
  const { state, pending, formProps, buttonProps } = useKeptForm<CloseState>(closeAccount, {});
  const closing = useRef(false);
  useEffect(() => {
    closing.current = pending;
  }, [pending]);
  // This form sits at the foot of a long page. What follows is read from the top.
  useEffect(() => () => void (closing.current && window.scrollTo(0, 0)), []);

  return (
    <form {...formProps} className="mt-6 max-w-[28rem] space-y-7">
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
