"use client";

import { useEffect, useRef } from "react";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";
import { sendContactMessage, type ContactState } from "./actions";

export function ContactForm() {
  const { state, pending, formProps, buttonProps } = useKeptForm<ContactState>(sendContactMessage, {});
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (state.sentFrom) heading.current?.focus();
  }, [state.sentFrom]);

  if (state.sentFrom) {
    return (
      <div className="space-y-6">
        <h2 ref={heading} tabIndex={-1} className="part-title mb-3! outline-none">
          Message sent
        </h2>
        <p className="[overflow-wrap:anywhere]">
          Thank you. Any answer will go to <strong>{state.sentFrom}</strong>.
        </p>
      </div>
    );
  }

  const problem = (name: "name" | "email" | "message") => ({
    "aria-invalid": state.errors?.[name] ? true : undefined,
    "aria-describedby": state.errors?.[name] ? `${name}-error` : undefined,
  });
  const note = (name: "name" | "email" | "message") =>
    state.errors?.[name] && (
      <p id={`${name}-error`} className="field-error">
        {state.errors[name]}
      </p>
    );

  return (
    <form {...formProps} className="space-y-6">
      <div>
        <label htmlFor="name" className="label">
          Your name
        </label>
        <input id="name" name="name" autoComplete="name" required maxLength={120} className="input mt-1" {...problem("name")} />
        {note("name")}
      </div>
      <div>
        <label htmlFor="email" className="label">
          Your email address
        </label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className="input mt-1" {...problem("email")} />
        {note("email")}
      </div>
      <div>
        <label htmlFor="message" className="label">
          Message
        </label>
        <textarea id="message" name="message" rows={7} required maxLength={5000} className="input mt-1" {...problem("message")} />
        {note("message")}
      </div>
      <FormStatus error={state.error} />
      <button {...buttonProps}>{pending ? "Sending…" : "Send message"}</button>
    </form>
  );
}
