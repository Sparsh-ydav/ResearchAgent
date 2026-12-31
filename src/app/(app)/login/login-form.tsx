"use client";

import { sendMagicLink, type LoginState } from "./actions";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";

export function LoginForm({ next }: { next?: string }) {
  const { state, pending, formProps, buttonProps } = useKeptForm<LoginState>(sendMagicLink, {});

  if (state.sentTo) {
    return (
      <FormStatus success={`Check ${state.sentTo} for a sign-in link, and open it in this browser.`} />
    );
  }

  return (
    <form {...formProps} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <div>
        <label htmlFor="email" className="label">
          Email address
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="input mt-1"
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "login-error" : undefined}
        />
      </div>
      <div id="login-error">
        <FormStatus error={state.error} />
      </div>
      <button {...buttonProps}>{pending ? "Sending…" : "Email me a sign-in link"}</button>
    </form>
  );
}
