"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FormStatus } from "@/components/form-status";
import type { SourceStatus } from "@/lib/database.types";
import { reviewSource, type ReviewState } from "./actions";

type Props = { projectId: string; sourceId: string; title: string; status: SourceStatus; note: string };

/** The professor's decision on one source: a button that opens a short form in place. */
export function ReviewForm({ projectId, sourceId, title, status, note }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [state, setState] = useState<ReviewState>({});
  const errors = state.errors ?? {};
  const toggled = useRef(false);

  // Opening moves to the first choice; closing returns to the button that opened it.
  useEffect(() => {
    if (!toggled.current) return;
    box.current?.querySelector<HTMLElement>(open ? "input:checked, input" : "button")?.focus();
  }, [open]);

  function toggle(next: boolean) {
    toggled.current = true;
    setOpen(next);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setState({});
    const result = await reviewSource(projectId, sourceId, data).catch(
      (): ReviewState => ({ error: "We couldn't reach the server. Check your connection and try again." }),
    );
    // Draw the errors first, so that there is a marked field to move to.
    flushSync(() => {
      setState(result);
      setPending(false);
    });
    if (result.saved) toggle(false);
    else if (result.errors) box.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid]")?.focus();
  }

  const verb = status === "pending" ? "Review" : "Change review";
  const id = (name: string) => `review-${name}-${sourceId}`;

  return (
    <div ref={box} className="mt-1">
      {!open && (
        <button
          type="button"
          className="btn-secondary"
          aria-label={`${verb}: ${title}`}
          onClick={() => {
            setState({});
            toggle(true);
          }}
        >
          {verb}
        </button>
      )}
      {open && (
        <form onSubmit={onSubmit} className="mt-3 max-w-xl space-y-4 border-l-[3px] border-ink pl-5" noValidate aria-label={`Review: ${title}`}>
          <fieldset>
            <legend className="label">Your decision</legend>
            <div className="mt-1 flex flex-wrap gap-x-7">
              {(["approved", "questioned"] as const).map((s) => (
                <label key={s} className="flex min-h-11 cursor-pointer items-center gap-2.5 capitalize">
                  <input
                    type="radio"
                    name="status"
                    value={s}
                    defaultChecked={status === s}
                    data-invalid={errors.status ? true : undefined}
                    aria-describedby={errors.status && id("status-error")}
                    className="size-5 accent-ink"
                  />
                  {s}
                </label>
              ))}
            </div>
            {errors.status && (
              <p id={id("status-error")} className="field-error">
                {errors.status}
              </p>
            )}
          </fieldset>
          <div>
            <label htmlFor={id("note")} className="label">
              Note to the student <span className="font-normal">(needed if you question it)</span>
            </label>
            <textarea
              id={id("note")}
              name="note"
              rows={3}
              maxLength={2000}
              defaultValue={note}
              readOnly={pending}
              className="input mt-1"
              aria-invalid={errors.note ? true : undefined}
              aria-describedby={errors.note && id("note-error")}
            />
            {errors.note && (
              <p id={id("note-error")} className="field-error">
                {errors.note}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <button type="submit" className="btn-primary aria-disabled:cursor-wait aria-disabled:opacity-60" aria-disabled={pending}>
              {pending ? "Saving…" : "Save review"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => !pending && toggle(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <FormStatus error={state.error} success={state.saved ? "Review saved." : undefined} />
    </div>
  );
}
