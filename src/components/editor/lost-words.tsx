"use client";

import { useState } from "react";

/** Offers back text that was typed here but deleted by someone else before it could be saved. */
export function LostWords({ texts, onDismiss }: { texts: string[]; onDismiss(): void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const text = texts.join("\n");
  return (
    <div role="alert" className={texts.length ? "mb-6 border-y-[3px] border-ink py-4" : ""}>
      {texts.length > 0 && (
        <>
          <p className="font-bold">Someone removed the text you were typing in. These unsaved words were left out:</p>
          <blockquote className="manuscript my-3 max-h-60 overflow-y-auto whitespace-pre-line [overflow-wrap:anywhere]" data-testid="lost-words">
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
            <button type="button" className="btn-secondary" onClick={onDismiss}>
              Dismiss
            </button>
          </div>
        </>
      )}
    </div>
  );
}
