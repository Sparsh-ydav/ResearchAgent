"use client";

import { useEffect, useRef, useState } from "react";
import { ASK_TO_SIGN_IN, SAVE_NOW, SIGNED_IN_AGAIN, SIGNED_OUT } from "@/components/session/news";
import { reportEditor } from "@/components/session/unsaved";
import type { SyncStatus } from "@/lib/sync/session";

function describe(status: SyncStatus | null, signedOut: boolean): string {
  if (!status) return "Opening…";
  if (status.broken) return "Stopped";
  if (!status.unsent && !status.refused) return "Saved";
  if (status.refused || signedOut) return "Not saved";
  return status.failing ? "Not saved, retrying…" : "Saving…";
}

/** Shows whether the text is saved. Screen readers hear only when saving stops working, and when it works again. */
export function SaveStatus({ status, onRetry, onSetAside }: { status: SyncStatus | null; onRetry(): void; onSetAside(): void }) {
  const [lapsed, setLapsed] = useState(false);
  const [forGood, setForGood] = useState(false);
  const signedOut = lapsed || (!!status?.refused && /expired/.test(status.refused));
  const text = describe(status, signedOut);
  const trouble = !!status && status.unsent && (status.failing || status.refused !== null || signedOut);
  const wasTrouble = useRef(false);
  const [news, setNews] = useState("");

  const unsent = !!status?.unsent;
  const kept = status?.kept ?? true;
  const editor = useRef({});
  useEffect(() => {
    const me = editor.current;
    reportEditor(me, { unsent, kept });
    return () => reportEditor(me, null);
  }, [unsent, kept]);

  // See session-watch.tsx: the person is signed in again, or is about to sign out.
  const retry = useRef(onRetry);
  useEffect(() => {
    retry.current = onRetry;
  });
  useEffect(() => {
    const out = (event: Event) => {
      setLapsed(true);
      setForGood((event as CustomEvent<boolean>).detail);
    };
    const back = () => setLapsed(false);
    window.addEventListener(SIGNED_OUT, out);
    window.addEventListener(SIGNED_IN_AGAIN, back);
    return () => {
      window.removeEventListener(SIGNED_OUT, out);
      window.removeEventListener(SIGNED_IN_AGAIN, back);
    };
  }, []);
  useEffect(() => {
    if (!unsent) return;
    const send = () => retry.current();
    window.addEventListener(SIGNED_IN_AGAIN, send);
    window.addEventListener(SAVE_NOW, send);
    return () => {
      window.removeEventListener(SIGNED_IN_AGAIN, send);
      window.removeEventListener(SAVE_NOW, send);
    };
  }, [unsent]);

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
          {signedOut ? (
            <button type="button" className="btn-secondary" onClick={() => window.dispatchEvent(new Event(ASK_TO_SIGN_IN))}>
              {forGood ? "What you can do" : "Sign in again"}
            </button>
          ) : (
            <button type="button" className="btn-secondary" onClick={onRetry}>
              Try now
            </button>
          )}
          {status.refused && !signedOut && (
            <button type="button" className="btn-secondary" onClick={onSetAside}>
              Set these edits aside
            </button>
          )}
          <span className="w-full pb-2">
            {signedOut ? "You're signed out. " : status.refused && `${status.refused} `}
            {status.refused && !signedOut && "If trying again doesn't help, set these edits aside: you go back to the last saved text, with your words beside it to copy. "}
            {forGood && signedOut
              ? "These edits can't be saved any more. Copy the ones you need."
              : status.kept
                ? `Your edits are kept in this browser until ${signedOut ? "you sign in again" : "they are saved"}.`
                : "This browser can't keep a copy of your edits. Leave this page open."}
          </span>
        </>
      )}
      <span role="status" className="sr-only">
        {news}
      </span>
    </div>
  );
}
