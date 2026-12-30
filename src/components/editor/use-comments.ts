"use client";

import { useCallback } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { countUnread, loadThreads } from "@/lib/comments";
import type { Database } from "@/lib/database.types";
import { useLoaded } from "./use-loaded";

/** A section's comment threads, and how many comments in each this person hasn't seen. */
export function useComments(supabase: SupabaseClient<Database>, sectionId: string) {
  const { data, failed, refresh } = useLoaded(
    useCallback(async () => {
      const [threads, unread] = await Promise.all([loadThreads(supabase, sectionId), supabase.rpc("unread_comments")]);
      return threads && { threads, unread: countUnread(unread.data ?? [], "thread_id") };
    }, [supabase, sectionId]),
  );

  const markRead = useCallback(
    async (threadId: string) => {
      const { error } = await supabase.rpc("mark_thread_read", { p_thread_id: threadId });
      if (!error) await refresh();
    },
    [supabase, refresh],
  );

  return { threads: data?.threads ?? null, unread: data?.unread ?? {}, failed, refresh, markRead };
}
