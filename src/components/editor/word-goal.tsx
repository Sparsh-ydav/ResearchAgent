"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { setWordGoal } from "@/app/(app)/projects/[id]/paper/goal-actions";
import { GOAL_DOTS, goalDots, parseGoal } from "@/lib/guides";
import { wordLabel } from "@/lib/sections";

type Props = { sectionId: string; words: number; goal: number | null; onChanged(): void };

/** The length of a section against its goal, and the goal itself, changed in place. */
export function WordGoal({ sectionId, words, goal: stored, onChanged }: Props) {
  // What was just saved, until the page has loaded it.
  const [saved, setSaved] = useState<{ goal: number | null; over: number | null } | null>(null);
  const goal = saved && saved.over === stored ? saved.goal : stored;
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();

  // The form is gone once it closes, so the keyboard goes back to the button that opened it.
  const closing = useRef(false);
  useEffect(() => {
    if (!editing && closing.current) opener.current?.focus();
    closing.current = editing;
  }, [editing]);

  function close() {
    setEditing(false);
    setError("");
  }

  async function save(next: number | null) {
    if (sending) return;
    setSending(true);
    const failure = await setWordGoal(sectionId, next).then(
      (r) => r.error ?? "",
      () => "We couldn't reach the server. Please try again.",
    );
    setSending(false);
    if (failure) {
      setError(failure);
      field.current?.focus();
      return;
    }
    setSaved({ goal: next, over: stored });
    setDone(next === null ? "Goal removed." : `Goal set to ${wordLabel(next)}.`);
    close();
    onChanged();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = parseGoal(typed);
    if (next !== null) return void save(next);
    setError("Enter a whole number from 1 to 100,000.");
    field.current?.focus();
  }

  if (editing) {
    return (
      <form
        noValidate
        className="word-goal"
        onSubmit={submit}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          close();
        }}
      >
        <label htmlFor={id} className="font-bold">
          Word goal
        </label>
        <input
          ref={field}
          id={id}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={9}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <button type="submit" aria-disabled={sending || undefined}>
          {sending ? "Saving…" : "Save goal"}
        </button>
        {goal !== null && (
          <button type="button" aria-disabled={sending || undefined} onClick={() => save(null)}>
            Remove goal
          </button>
        )}
        <button type="button" onClick={close}>
          Cancel
        </button>
        {error && (
          <p id={`${id}-error`} role="alert" className="field-error w-full">
            {error}
          </p>
        )}
      </form>
    );
  }

  const filled = goal === null ? 0 : goalDots(words, goal);
  return (
    <div className="word-goal">
      {goal !== null && (
        <span aria-hidden="true" className="goal-dots" data-reached={filled === GOAL_DOTS || undefined}>
          {Array.from({ length: GOAL_DOTS }, (_, i) => (
            <i key={i} data-on={i < filled || undefined} />
          ))}
        </span>
      )}
      <span className="goal-count">{goal === null ? wordLabel(words) : `${words.toLocaleString("en-GB")} of ${wordLabel(goal)}`}</span>
      <button
        ref={opener}
        type="button"
        onClick={() => {
          setTyped(goal === null ? "" : String(goal));
          setDone("");
          setEditing(true);
        }}
      >
        {goal === null ? "Set a goal" : "Change goal"}
      </button>
      <span role="status" className="sr-only">
        {done}
      </span>
    </div>
  );
}
