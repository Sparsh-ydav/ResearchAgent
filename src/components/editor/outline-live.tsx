"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { countUnread } from "@/lib/comments";
import type { Database, SectionStatus } from "@/lib/database.types";
import { countWords } from "@/lib/words";

/** What the writing screen knows about every section of the paper. */
export type OutlineSection = {
  id: string;
  title: string;
  status: SectionStatus;
  word_count: number;
  word_goal: number | null;
  last_edited_at: string | null;
  last_edited_by: string | null;
};

/**
 * Something read from the text, looked at again shortly after each change. Typing doesn't wait for it,
 * and only the component that uses it is drawn again, and only when it differs. `read` must be stable.
 */
export function useFromText<T>(editor: Editor | null, read: (doc: Node) => T, initial: T | (() => T), same: (a: T, b: T) => boolean = Object.is): T {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      timer = undefined;
      const next = read(editor.state.doc);
      setValue((now) => (same(now, next) ? now : next));
    };
    const onUpdate = () => {
      timer ??= setTimeout(look, 300);
    };
    look();
    editor.on("update", onUpdate);
    return () => {
      clearTimeout(timer);
      editor.off("update", onUpdate);
    };
  }, [editor, read, same]);
  return value;
}

// An edit replaces only the blocks it touches, so the others needn't be counted again.
const counted = new WeakMap<Node, number>();

export function wordsIn(doc: Node): number {
  let sum = 0;
  doc.forEach((block) => {
    let words = counted.get(block);
    if (words === undefined) counted.set(block, (words = countWords(block.toJSON())));
    sum += words;
  });
  return sum;
}

/** Every section of the paper in order, and the comments in each that this person hasn't read. */
export function useOutline(supabase: SupabaseClient<Database>, projectId: string, initial: OutlineSection[], initialUnread: Record<string, number>) {
  const [sections, setSections] = useState(initial);
  const [unread, setUnread] = useState(initialUnread);
  const request = useRef(0);
  const unreadRequest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const refresh = useCallback(async () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const mine = ++request.current;
    const { data } = await supabase
      .from("sections")
      .select("id, title, status, word_count, word_goal, last_edited_at, last_edited_by")
      .eq("project_id", projectId)
      .order("position");
    // Nothing at all means the project can't be read now, not that the paper is empty.
    if (data?.length && mine === request.current) setSections((now) => (JSON.stringify(now) === JSON.stringify(data) ? now : data));
  }, [supabase, projectId]);

  /** For news that comes with every few words someone types. */
  const refreshSoon = useCallback(() => {
    timer.current ??= setTimeout(() => void refresh(), 400);
  }, [refresh]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const refreshUnread = useCallback(async () => {
    const mine = ++unreadRequest.current;
    const { data } = await supabase.rpc("unread_comments");
    if (data && mine === unreadRequest.current) setUnread(countUnread(data, "section_id"));
  }, [supabase]);

  return { sections, unread, refresh, refreshSoon, refreshUnread };
}
