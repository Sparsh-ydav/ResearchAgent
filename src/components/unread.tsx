"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { countUnread } from "@/lib/comments";
import { clientLater } from "@/lib/supabase/later";
import { openProjectChannel } from "@/lib/sync/channel";

/** "2 new", for a list or a heading where `of` says what is new. Nothing when there is nothing. */
export function UnreadBadge({ count, of = "comments" }: { count: number; of?: "comments" | "" }) {
  if (!count) return null;
  return (
    <span className="badge" data-testid="unread">
      {count} new{of ? (count === 1 ? " comment" : ` ${of}`) : ""}
    </span>
  );
}

const Counts = createContext<Record<string, number>>({});

/** The most projects to listen to at once. Others are brought up to date when the page is looked at again. */
const LIVE = 20;

/** Keeps the unread badges in a list of projects, and the list itself, up to date. */
export function UnreadProjects({ projectIds, initial, children }: { projectIds: string[]; initial: Record<string, number>; children: React.ReactNode }) {
  const [counts, setCounts] = useState(initial);
  const request = useRef(0);
  const router = useRouter();
  const refresh = useCallback(async () => {
    const mine = ++request.current;
    const { data } = await clientLater().then((supabase) => supabase.rpc("unread_comments"), () => ({ data: null }));
    if (data && mine === request.current) setCounts(countUnread(data, "project_id"));
  }, []);

  const ids = projectIds.slice(0, LIVE).join();
  useEffect(() => {
    const leave = ids.split(",").filter(Boolean).map((id) =>
      openProjectChannel(clientLater, id, {
        onEvent: (event) => {
          if (event === "comments") void refresh();
          else if (event === "project") router.refresh(); // deleted by someone else
        },
        onJoined: () => {},
      }),
    );
    const onVisible = () => void (!document.hidden && refresh());
    onVisible(); // what was read or written since the server drew the page
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      leave.forEach((close) => close());
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ids, refresh, router]);

  return <Counts.Provider value={counts}>{children}</Counts.Provider>;
}

export function ProjectUnread({ projectId }: { projectId: string }) {
  return <UnreadBadge count={useContext(Counts)[projectId] ?? 0} />;
}
