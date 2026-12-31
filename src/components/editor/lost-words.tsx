"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { lostStore, type Lost } from "@/lib/sync/lost-store";

const NONE: Lost[] = [];

type Props = {
  userId: string;
  sectionId: string;
  /** The notice appeared or grew, and takes more room. */
  onGrow(): void;
  onDismissed(): void;
};

/** Offers back text that was typed here but deleted by someone else before it could be saved. */
export function LostWords({ userId, sectionId, onGrow, onDismissed }: Props) {
  const store = useMemo(() => lostStore(userId, sectionId), [userId, sectionId]);
  const lost = useSyncExternalStore(store.subscribe, store.list, () => NONE);
  const [copied, setCopied] = useState<string | null>(null);
  const text = lost.map((entry) => entry.text).join("\n");

  useEffect(() => {
    if (text) onGrow();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the words change
  }, [text]);

  return (
    <div role="alert" className={text ? "mt-1 border-t-2 border-ink pt-2" : ""}>
      {text && (
        <>
          <p className="text-base font-bold">Someone removed the text you were typing in. These unsaved words were left out:</p>
          <blockquote tabIndex={0} aria-label="Unsaved words" className="lost-words" data-testid="lost-words">
            {text}
          </blockquote>
          <div className="flex flex-wrap gap-x-6">
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(text);
                  setCopied(text);
                } catch {
                  setCopied(null);
                }
              }}
            >
              {copied === text ? "Copied" : "Copy words"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                store.dismiss(lost);
                onDismissed();
              }}
            >
              Dismiss
            </button>
          </div>
        </>
      )}
    </div>
  );
}
