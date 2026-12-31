"use client";

import { useRef, useState } from "react";
import { setSectionStatus, type ActionResult } from "@/app/(app)/projects/[id]/paper/actions";
import { FormStatus } from "@/components/form-status";
import type { SectionStatus } from "@/lib/database.types";
import { STATUS_LABELS } from "@/lib/sections";
import type { SyncSession } from "@/lib/sync/session";
import { StatusMark } from "./status-mark";

type Props = {
  sectionId: string;
  status: SectionStatus;
  words: number;
  isProfessor: boolean;
  session: SyncSession | null;
  onChanged(): void;
};

/** Shows a section's status, and the changes this person may make to it. */
export function StatusControls({ sectionId, status, words, isProfessor, session, onChanged }: Props) {
  // Not a transition: Next.js drops an action when its page is left, and a transition waiting for one
  // that never answers would block the way out.
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ActionResult & { to?: SectionStatus }>({});
  const heading = useRef<HTMLHeadingElement>(null);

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
    <section aria-labelledby="status-heading" className="border-t-[3px] border-ink pt-3">
      <h2 id="status-heading" ref={heading} tabIndex={-1} className="font-bold">
        Status
      </h2>
      <p className="my-1" data-testid="section-status">
        <StatusMark status={status} />
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 empty:hidden">
        {isProfessor && status === "ready_for_review" && button("approved", "Approve", "btn-primary")}
        {isProfessor && (status === "ready_for_review" || status === "approved") && button("drafting", "Send back to drafting", "btn-secondary")}
        {!isProfessor && (status === "not_started" || status === "drafting") && words > 0 && button("ready_for_review", "Mark ready for review", "btn-primary")}
        {!isProfessor && status === "ready_for_review" && button("drafting", "Back to drafting", "btn-secondary")}
      </div>
      {isProfessor && (status === "not_started" || status === "drafting") && (
        <p className="text-base">You can approve this section once the student marks it ready for review.</p>
      )}
      <FormStatus error={result.error} success={result.to === status && !result.error ? `Changed to ${STATUS_LABELS[status].toLowerCase()}.` : undefined} />
    </section>
  );
}
