"use client";

import { useId, useRef } from "react";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";

type State = { error?: string };
type Props = {
  /** The button that asks. `label` names it in full where its text alone would be ambiguous. */
  button: string;
  label?: string;
  className?: string;
  title: string;
  /** What will happen. */
  children: React.ReactNode;
  confirm: string;
  pendingText: string;
  cancel?: string;
  /** Text to copy out before the button works. The server action checks it, as the field `typed`. */
  typed?: string;
  action(previous: State, form: FormData): Promise<State>;
};

/** A button that asks once more, in a dialog, before doing something with consequences. */
export function ConfirmDialog({ button, label, className = "btn-secondary", title, children, confirm, pendingText, cancel = "Cancel", typed, action }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const safe = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { state, pending, form, formProps, buttonProps } = useKeptForm<State>(action, {});

  function open() {
    dialog.current?.showModal();
    // Not on the button that does it.
    (form.current?.querySelector<HTMLElement>("input") ?? safe.current)?.focus();
  }
  const close = () => !pending && dialog.current?.close();

  return (
    <>
      <button type="button" className={className} aria-label={label} aria-haspopup="dialog" onClick={open}>
        {button}
      </button>
      <dialog
        ref={dialog}
        className="confirm"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        onCancel={(event) => pending && event.preventDefault()}
        onClick={(event) => event.target === dialog.current && close()}
      >
        <div className="confirm-body">
          <h2 id={`${id}-title`} className="part-title">
            {title}
          </h2>
          <div id={`${id}-text`} className="space-y-3">
            {children}
          </div>
          <form {...formProps} className="mt-6 space-y-5">
            {typed !== undefined && (
              <div>
                <label htmlFor={`${id}-typed`} className="label">
                  To confirm, type the title:
                </label>
                <p id={`${id}-wanted`} className="font-display text-xl leading-snug select-all [overflow-wrap:anywhere]">
                  {typed}
                </p>
                <input
                  id={`${id}-typed`}
                  name="typed"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="input mt-2"
                  aria-invalid={state.error ? true : undefined}
                  aria-describedby={`${id}-wanted ${id}-status`}
                />
              </div>
            )}
            <div id={`${id}-status`}>
              <FormStatus error={state.error} />
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <button {...buttonProps} className={`${buttonProps.className} max-w-full whitespace-normal py-2`}>
                {pending ? pendingText : confirm}
              </button>
              <button ref={safe} type="button" className="btn-secondary" onClick={close}>
                {cancel}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
