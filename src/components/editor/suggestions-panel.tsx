"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { decideSuggestion } from "@/app/(app)/projects/[id]/paper/actions";
import { FormStatus } from "@/components/form-status";
import { WordDiff } from "@/components/word-diff";
import type { SuggestionDecision, SuggestionKind } from "@/lib/database.types";
import { diffWords } from "@/lib/diff";
import { formatDateTime } from "@/lib/format";
import { memberLabel, type Member } from "@/lib/sections";
import { MAX_NOTE, SUGGESTION_KINDS, type Suggestion } from "@/lib/suggestions";

/** Whether this person can ask the AI: guests must sign in by email first, and the site needs a key. */
export type Access = "ready" | "guest" | "unavailable";

/** The words a student wants a suggestion for, or why they can't have one. */
export type Ask = { quote: string; problem: string | null };

type Props = {
  suggestions: Suggestion[] | null;
  failed: boolean;
  members: Member[];
  isProfessor: boolean;
  access: Access;
  /** Open suggestions whose original words are still as they were. */
  applicable: Set<string>;
  active: string | null;
  ask: Ask | null;
  onAsk(kind: SuggestionKind): Promise<string | null>;
  onCancel(): void;
  onShow(id: string): void;
  onChanged(): Promise<void>;
};

/** What the AI suggested for a section, and what the professor decided. */
export function SuggestionsPanel(props: Props) {
  const { suggestions, failed, isProfessor, active, ask } = props;
  const [decided, setDecided] = useState(false);
  const [outcome, setOutcome] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const count = (done: boolean) => suggestions?.filter((s) => !!s.decision === done).length ?? 0;
  const shown = suggestions?.filter((s) => !!s.decision === decided || s.id === active) ?? [];

  return (
    <section aria-labelledby="suggestions-heading" className="border-t-[3px] border-ink pt-3">
      <h2 id="suggestions-heading" ref={heading} tabIndex={-1} className="font-bold">
        AI suggestions
      </h2>
      {ask && <AskForm key={ask.quote} {...props} ask={ask} />}

      <div role="group" aria-label="Show suggestions" className="mt-1 flex gap-x-5">
        {[false, true].map((done) => (
          <button key={String(done)} type="button" aria-pressed={decided === done} onClick={() => setDecided(done)} className="filter-tab">
            {done ? "Decided" : "Waiting"} ({count(done)})
          </button>
        ))}
      </div>
      <FormStatus success={outcome} />
      {failed && (
        <p role="alert" className="mt-2 font-bold text-red-800">
          We couldn&apos;t load the suggestions. Refresh to try again.
        </p>
      )}
      {!suggestions && !failed && <p className="mt-2 text-base">Loading suggestions…</p>}
      {suggestions && shown.length === 0 && !ask && (
        <p className="mt-2 text-base">
          {decided ? "Nothing decided yet." : isProfessor ? "Nothing is waiting for you." : "Nothing is waiting. Select some text and press Improve to ask for a suggestion. Your professor decides whether it is used."}
        </p>
      )}
      <ul aria-label="Suggestions" className="mt-2">
        {shown.map((suggestion) => (
          <Item
            key={suggestion.id}
            {...props}
            suggestion={suggestion}
            onDecided={(message) => {
              // The buttons just used are gone, so the keyboard needs somewhere to continue from.
              setOutcome(message);
              if (message) heading.current?.focus();
            }}
          />
        ))}
      </ul>
    </section>
  );
}

function AskForm({ ask, access, onAsk, onCancel }: Props & { ask: Ask }) {
  const [asking, setAsking] = useState<SuggestionKind | null>(null);
  const [error, setError] = useState("");
  const blocked =
    access === "unavailable" ? "AI suggestions aren't set up on this site yet." : access === "guest" ? "Guests can't ask for AI suggestions." : ask.problem;

  return (
    <div
      role="group"
      aria-label="Ask for a suggestion"
      className="my-3 border-y-2 border-ink py-3"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !asking) onCancel();
      }}
    >
      {blocked ? (
        <p role="alert" className="text-base">
          {blocked}{" "}
          {access === "guest" && (
            <>
              <Link href="/login" className="font-bold underline underline-offset-4 hover:text-blue">
                Sign in with your email
              </Link>{" "}
              and ask your professor to invite that address.
            </>
          )}
        </p>
      ) : (
        <>
          <span className="thread-quote thread-quote-ai line-clamp-3">{ask.quote}</span>
          <p className="mt-2 text-base">These words are sent to Google’s Gemini, which rewrites them. Your professor sees the result and decides.</p>
          <div className="mt-2 grid gap-2">
            {(Object.keys(SUGGESTION_KINDS) as SuggestionKind[]).map((kind, i) => (
              <button
                key={kind}
                type="button"
                autoFocus={i === 0}
                aria-disabled={asking !== null}
                className="btn-outline"
                onClick={async () => {
                  if (asking) return;
                  setAsking(kind);
                  setError("");
                  const problem = await onAsk(kind);
                  setAsking(null);
                  setError(problem ?? "");
                }}
              >
                {asking === kind ? "Asking…" : SUGGESTION_KINDS[kind]}
              </button>
            ))}
          </div>
        </>
      )}
      {!asking && (
        <button type="button" autoFocus={!!blocked} className="btn-secondary mt-1" onClick={onCancel}>
          {blocked ? "Close" : "Cancel"}
        </button>
      )}
      <p role="status" className="text-base">
        {asking && "This can take up to a minute. You can go on writing."}
      </p>
      <FormStatus error={error} />
    </div>
  );
}

function Item({ suggestion, members, isProfessor, applicable, active, onShow, onChanged, onDecided }: Props & { suggestion: Suggestion; onDecided(message: string): void }) {
  const { id, kind, original, suggested, model, requested_by, created_at, decision } = suggestion;
  const parts = useMemo(() => diffWords(original, suggested), [original, suggested]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fits = applicable.has(id);

  async function decide(outcome: SuggestionDecision) {
    if (busy) return;
    setBusy(true);
    onDecided("");
    const problem = await decideSuggestion(id, outcome, note.trim()).then((r) => r.error ?? "", () => "We couldn't reach the server. Please try again.");
    setError(problem);
    await onChanged();
    setBusy(false);
    if (!problem) onDecided(outcome === "approved" ? "Suggestion approved. It is now in the text." : "Suggestion rejected. The text is unchanged.");
  }

  return (
    <li data-note={id} tabIndex={-1} className={`thread py-3 ${id === active ? "thread-open" : ""}`}>
      <p className="font-bold">{SUGGESTION_KINDS[kind]}</p>
      <p className="text-[15px] [overflow-wrap:anywhere]">
        Asked by {memberLabel(members, requested_by)}, {formatDateTime(created_at)}. Written by {model}.
      </p>
      <p className="thread-quote thread-quote-ai my-2 max-h-96 overflow-y-auto" data-testid="suggestion-diff">
        <WordDiff parts={parts} />
      </p>

      {decision ? (
        <div className="text-base">
          <p>
            <strong>{decision.decision === "approved" ? "Approved" : "Rejected"}</strong> by {memberLabel(members, decision.decided_by)},{" "}
            {formatDateTime(decision.decided_at)}
          </p>
          {decision.note && <p className="whitespace-pre-line [overflow-wrap:anywhere]">Note: {decision.note}</p>}
        </div>
      ) : (
        <>
          {fits ? (
            <button type="button" className="btn-secondary text-base" onClick={() => onShow(id)}>
              Show in text
            </button>
          ) : (
            <p className="text-base">
              <strong>Conflict:</strong> the original words have changed since, so this can&apos;t be applied{isProfessor ? ". You can only reject it." : "."}
            </p>
          )}
          {isProfessor ? (
            <>
              <label htmlFor={`note-${id}`} className="label mt-1 text-base">
                Note <span className="font-normal">(optional)</span>
              </label>
              <textarea id={`note-${id}`} rows={2} maxLength={MAX_NOTE} value={note} onChange={(event) => setNote(event.target.value)} className="input mt-1 text-base" />
              <div className="mt-3 flex flex-wrap items-center gap-x-5">
                {fits && (
                  <button type="button" className="btn-primary" aria-disabled={busy} onClick={() => decide("approved")}>
                    Approve
                  </button>
                )}
                <button type="button" className={fits ? "btn-secondary" : "btn-outline"} aria-disabled={busy} onClick={() => decide("rejected")}>
                  Reject
                </button>
              </div>
            </>
          ) : (
            <p className="text-base">Waiting for your professor.</p>
          )}
        </>
      )}
      <FormStatus error={error} />
    </li>
  );
}
