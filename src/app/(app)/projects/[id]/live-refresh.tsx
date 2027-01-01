"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { openProjectChannel } from "@/lib/sync/channel";

/**
 * Draws the page again when one of these things changes in the project. A project that has been
 * deleted, or that the reader was removed from, then turns into "Not found".
 */
export function LiveRefresh({ projectId, on }: { projectId: string; on: string[] }) {
  const router = useRouter();
  const events = useRef(on);
  useEffect(() => {
    events.current = on;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 150); // one change can announce several things
    };
    const leave = openProjectChannel(createClient(), projectId, {
      onEvent: (event) => {
        if (events.current.includes(event) || event === "project" || event === "members") refresh();
      },
      onJoined: refresh, // changes made while this page wasn't listening
    });
    return () => {
      clearTimeout(timer);
      leave();
    };
  }, [projectId, router]);

  return null;
}
