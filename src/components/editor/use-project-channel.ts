"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { parseViewers, type Viewer } from "@/lib/sections";
import { openProjectChannel } from "@/lib/sync/channel";

type Handlers = { onEvent(event: string, payload: unknown): void; onJoined(): void };

/** Joins a project's live channel while the page is open. With `sectionId`, tells others it is being viewed. */
export function useProjectChannel(projectId: string, handlers: Handlers, userId?: string, sectionId?: string) {
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [connected, setConnected] = useState(true); // until told otherwise
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    let joined = false;
    const leave = openProjectChannel(
      createClient(),
      projectId,
      {
        onEvent: (event, payload) => latest.current.onEvent(event, payload),
        onJoined: () => {
          joined = true;
          setConnected(true);
          latest.current.onJoined();
        },
        onDropped: () => {
          joined = false;
          setConnected(false);
          setViewers([]);
        },
        onPresence: (state) => setViewers(parseViewers(state)),
      },
      userId && sectionId ? { user_id: userId, section_id: sectionId } : undefined,
    );
    // Without the channel, look for news by asking.
    const poll = setInterval(() => {
      if (!joined && !document.hidden) latest.current.onJoined();
    }, 15_000);
    return () => {
      clearInterval(poll);
      leave();
    };
  }, [projectId, userId, sectionId]);

  return { viewers, connected };
}
