"use client";

import { useEffect, useRef, useState } from "react";
import { setSectionStatus, type ActionResult } from "@/app/(app)/projects/[id]/paper/actions";
import { FormStatus } from "@/components/form-status";
import type { SectionStatus } from "@/lib/database.types";
import { STATUS_LABELS } from "@/lib/sections";
import type { SyncSession } from "@/lib/sync/session";
import { StatusMark } from "./status-mark";

const MAIN = "btn-primary min-h-11! px-4! text-base!";

type Props = {
  sectionId: string;
  status: SectionStatus;
  /** There is something to review. */
  written: boolean;
  isProfessor: boolean;
  session: SyncSession | null;
  onChanged(): void;
};

/** A section's status and the changes this person may make to it, in one line. */
export function StatusControls({ sectionId, status, written, isProfessor, session, onChanged }: Props) {
  // Not a transition: Next.js drops an action when its page is left, and a transition waiting for one
  // that never answers would block the way out.
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ActionResult & { to?: SectionStatus }>({});
  const heading = useRef<HTMLHeadingElement>(null);

  // Good news needn't stay beside the text.
  useEffect(() => {
    if (!result.to || result.error) return;
    const timer = setTimeout(() => setResult({}), 8000);
    return () => clearTimeout(timer);
  }, [result]);

  async function change(to: SectionStatus) {
    if (!session || pending) return;
    const onScreen = session.version;
    setPending(true);
    let outcome: ActionResult;
    try {
      if (!(await session.flush())) outcome = { error: "Your latest edits aren't saved yet. Try again once they are." };
      // A student vouches for the text they just saved; a professor, for the text they were looking at.
      else outcome = await setSectionStatus(sectionId, to, isProfessor ? onScreen : session.version);
    } catch {
      outcome = { error: "We couldn't reach the server. Please try again." };
    }
    setPending(false);
    setResult({ ...outcome, to });
    if (outcome.error) return;
    onChanged();
    heading.current?.focus(); // the button that was pressed is about to go
  }

  const button = (to: SectionStatus, label: string, className: string) => (
    <button type="button" className={className} aria-disabled={pending || !session} onClick={() => change(to)}>
      {label}
    </button>
  );

  return (
    <section aria-label="Status" className="workspace-status">
      <FormStatus error={result.error} success={result.to === status && !result.error ? `Changed to ${STATUS_LABELS[status].toLowerCase()}.` : undefined} />
      {isProfessor && (status === "not_started" || status === "drafting") && (
        <p className="text-base">You can approve this section once the student marks it ready for review.</p>
      )}
      <h2 ref={heading} tabIndex={-1}>
        <span className="sr-only">Status: </span>
        <span data-testid="section-status">
          <StatusMark status={status} />
        </span>
      </h2>
      {isProfessor && (status === "ready_for_review" || status === "approved") && button("drafting", "Send back to drafting", "btn-secondary text-base")}
      {isProfessor && status === "ready_for_review" && button("approved", "Approve", MAIN)}
      {!isProfessor && (status === "not_started" || status === "drafting") && written && button("ready_for_review", "Mark ready for review", MAIN)}
      {!isProfessor && status === "ready_for_review" && button("drafting", "Back to drafting", "btn-secondary text-base")}
    </section>
  );
}
