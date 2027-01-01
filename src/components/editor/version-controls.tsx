"use client";

import { useState } from "react";
import Link from "@/components/link";
import { saveVersion, type ActionResult } from "@/app/(app)/projects/[id]/paper/actions";
import { FormStatus } from "@/components/form-status";
import type { SyncSession } from "@/lib/sync/session";

type Props = { sectionId: string; path: string; canSave: boolean; session: SyncSession | null };

/** Saves the text as a version to come back to, and leads to the earlier ones. */
export function VersionControls({ sectionId, path, canSave, session }: Props) {
  const [pending, setPending] = useState(false); // not a transition, see StatusControls
  const [result, setResult] = useState<ActionResult & { saved?: boolean }>({});

  async function save() {
    if (!session || pending) return;
    setPending(true);
    setResult({});
    let outcome: ActionResult;
    try {
      if (!(await session.flush())) outcome = { error: "Your latest edits aren't saved yet. Try again once they are." };
      else outcome = await saveVersion(sectionId, session.version);
    } catch {
      outcome = { error: "We couldn't reach the server. Please try again." };
    }
    setPending(false);
    setResult({ ...outcome, saved: !outcome.error });
  }

  return (
    <section aria-labelledby="versions-heading">
      <h2 id="versions-heading" className="font-bold">
        Versions
      </h2>
      <p className="text-base">
        {canSave ? "Save one before a big change, and you can compare it or go back to it." : "Earlier states of this section, to read and compare."}
      </p>
      <div className="flex flex-wrap gap-x-6">
        {canSave && (
          <button type="button" className="btn-secondary" aria-disabled={pending || !session} onClick={save}>
            Save version
          </button>
        )}
        <Link href={path} className="btn-secondary">
          See versions
        </Link>
      </div>
      <FormStatus error={result.error} success={result.saved ? "Version saved." : undefined} />
    </section>
  );
}
