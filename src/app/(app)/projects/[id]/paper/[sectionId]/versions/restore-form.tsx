"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { FormStatus } from "@/components/form-status";
import { restoreVersion, type ActionResult } from "../../actions";

type Props = { versionId: string; number: number; same: boolean; sectionPath: string };

/** Brings an older version back, after asking once. */
export function RestoreForm({ versionId, number, same, sectionPath }: Props) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<ActionResult & { done?: boolean }>({});
  const [pending, setPending] = useState(false); // not a transition, see StatusControls
  const question = useRef<HTMLParagraphElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (asking) question.current?.focus();
  }, [asking]);

  async function restore() {
    if (pending) return;
    setPending(true);
    const outcome: ActionResult = await restoreVersion(versionId).catch(() => ({ error: "We couldn't reach the server. Please try again." }));
    setPending(false);
    setResult({ ...outcome, done: !outcome.error });
    setAsking(false);
    router.refresh();
  }

  return (
    <div className="mt-4">
      {asking ? (
        <div className="border-y-2 border-ink py-3">
          <p ref={question} tabIndex={-1}>
            Replace the whole section with version {number}? The text as it is now stays in the list of versions. Comments and AI suggestions made since then
            lose their place in the text.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-5">
            <button type="button" className="btn-primary" aria-disabled={pending} onClick={restore}>
              {pending ? "Restoring…" : `Restore version ${number}`}
            </button>
            <button
              type="button"
              className="btn-secondary"
              aria-disabled={pending}
              onClick={() => {
                if (pending) return;
                setAsking(false);
                requestAnimationFrame(() => opener.current?.focus());
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : same ? (
        !result.done && <p>The section reads like this now.</p>
      ) : (
        <button
          ref={opener}
          type="button"
          className="btn-outline"
          onClick={() => {
            setResult({});
            setAsking(true);
          }}
        >
          Restore this version
        </button>
      )}
      <FormStatus error={result.error} success={result.done ? `Version ${number} is back in the section.` : undefined} />
      {result.done && (
        <Link href={sectionPath} className="btn-secondary">
          Open the section
        </Link>
      )}
    </div>
  );
}
