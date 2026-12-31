"use client";

import { useEffect, useRef, useState } from "react";
import type { SyncStatus } from "@/lib/sync/session";

function describe(status: SyncStatus | null): string {
  if (!status) return "Opening…";
  if (status.broken) return "Stopped";
  if (status.refused) return "Not saved";
  if (!status.unsent) return "Saved";
  return status.failing ? "Not saved, retrying…" : "Saving…";
}

/** Shows whether the text is saved. Screen readers hear only when saving stops working, and when it works again. */
export function SaveStatus({ status, onRetry, onSetAside }: { status: SyncStatus | null; onRetry(): void; onSetAside(): void }) {
  const text = describe(status);
  const trouble = !!status && status.unsent && (status.failing || status.refused !== null);
  const wasTrouble = useRef(false);
  const [news, setNews] = useState("");

  useEffect(() => {
    if (trouble) setNews("Your edits are not reaching the server. Trying again.");
    else if (wasTrouble.current && status && !status.unsent) setNews("Your edits are on the server again.");
    else return;
    wasTrouble.current = trouble;
  }, [trouble, status]);

  return (
    <div className="flex flex-wrap items-center gap-x-5 text-base">
      <span data-testid="save-status" className={trouble ? "font-bold text-red-800" : ""}>
        {text}
      </span>
      {trouble && (
        <>
          <button type="button" className="btn-secondary" onClick={onRetry}>
            Try now
          </button>
          {status.refused && !/expired/.test(status.refused) && (
            <button type="button" className="btn-secondary" onClick={onSetAside}>
              Set these edits aside
            </button>
          )}
          {status.refused && /expired/.test(status.refused) && (
            <a href="/login" target="_blank" className="btn-secondary">
              Sign in<span className="sr-only"> in a new tab</span>
            </a>
          )}
          <span className="w-full pb-2">
            {status.refused && `${status.refused} `}
            {status.refused && !/expired/.test(status.refused) && "If trying again doesn't help, set these edits aside: you go back to the last saved text, with your words beside it to copy. "}
            {status.kept ? "Your edits are kept in this browser until they are saved." : "This browser can't keep a copy of your edits. Leave this page open."}
          </span>
        </>
      )}
      <span role="status" className="sr-only">
        {news}
      </span>
    </div>
  );
}
