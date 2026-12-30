"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadThreads, type Thread } from "@/lib/comments";
import type { Database } from "@/lib/database.types";

/** A section's comment threads, and how many comments in each this person hasn't seen. */
export function useComments(supabase: SupabaseClient<Database>, sectionId: string) {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++request.current;
    const [loaded, news] = await Promise.all([loadThreads(supabase, sectionId), supabase.rpc("unread_comments")]);
    if (mine !== request.current) return;
    setFailed(!loaded);
    if (loaded) setThreads(loaded);
    if (news.data) setUnread(Object.fromEntries(news.data.map((row) => [row.thread_id, row.unread])));
  }, [supabase, sectionId]);

  const markRead = useCallback(
    async (threadId: string) => {
      const { error } = await supabase.rpc("mark_thread_read", { p_thread_id: threadId });
      if (!error) await refresh();
    },
    [supabase, refresh],
  );

  useEffect(() => {
    const onVisible = () => void (!document.hidden && refresh());
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  return { threads, failed, unread, refresh, markRead };
}
