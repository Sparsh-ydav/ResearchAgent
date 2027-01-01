"use client";

import { useEffect, useState } from "react";
import { newsChannel } from "@/components/session/news";

/** Leaves the work to the tab that was waiting for this. If there is none, this one opens the page itself. */
export function Done({ next, userId }: { next: string; userId: string }) {
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    let found = false;
    const news = newsChannel((item) => {
      if (item.kind !== "waiting" || item.userId !== userId) return;
      found = true;
      setWaiting(true);
    });
    news.tell({ kind: "anyone waiting?", userId });
    const timer = setTimeout(() => !found && window.location.replace(next), 1_500);
    return () => {
      clearTimeout(timer);
      news.close();
    };
  }, [next, userId]);

  return (
    <div className="space-y-6">
      <p role="status" className="max-w-[48ch]">
        {waiting ? (
          <>
            <strong>Your page is still open in another tab.</strong> It is carrying on by itself, so you can close this tab and go back to it.
          </>
        ) : (
          "Opening the page you were on…"
        )}
      </p>
      <a href={next} className={waiting ? "btn-outline" : "btn-primary"}>
        Open the page here
      </a>
    </div>
  );
}
