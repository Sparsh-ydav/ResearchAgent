import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export const MAX_COMMENT = 5000;

export type Comment = Database["public"]["Tables"]["comments"]["Row"];
export type Thread = Database["public"]["Tables"]["comment_threads"]["Row"] & { comments: Comment[] };
export type Unread = Database["public"]["Functions"]["unread_comments"]["Returns"][number];

const PAGE = 1000; // PostgREST returns no more rows than this at once
const IDS = 100; // ids in one address

/** All rows of a query, a page at a time. Null if any page fails. */
export async function everyRow<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[] | null> {
  const all: T[] = [];
  for (;;) {
    const { data, error } = await page(all.length, all.length + PAGE - 1);
    if (error || !data) return null;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

/** A section's threads with their comments, oldest first. Null if they can't be loaded. */
export async function loadThreads(supabase: SupabaseClient<Database>, sectionId: string): Promise<Thread[] | null> {
  const threads = await everyRow((from, to) =>
    supabase.from("comment_threads").select("*").eq("section_id", sectionId).order("created_at").order("id").range(from, to),
  );
  if (!threads) return null;

  const comments = new Map<string, Comment[]>(threads.map((t) => [t.id, []]));
  for (let i = 0; i < threads.length; i += IDS) {
    const ids = threads.slice(i, i + IDS).map((t) => t.id);
    for (let from = 0; ; from += PAGE) {
      const page = await supabase
        .from("comments")
        .select("*")
        .in("thread_id", ids)
        .order("created_at")
        .order("id")
        .range(from, from + PAGE - 1);
      if (page.error) return null;
      page.data.forEach((c) => comments.get(c.thread_id)?.push(c));
      if (page.data.length < PAGE) break;
    }
  }
  return threads.map((t) => ({ ...t, comments: comments.get(t.id)! }));
}

/** Unread comments per project, section or thread. */
export function countUnread(rows: Unread[], by: "project_id" | "section_id" | "thread_id"): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[row[by]] = (counts[row[by]] ?? 0) + row.unread;
  return counts;
}

/** Threads in the order of the words they are about; those whose words are gone come last, oldest first. */
export function inReadingOrder<T extends { id: string; created_at: string }>(threads: T[], positions: Map<string, number>): T[] {
  const at = (t: T) => positions.get(t.id) ?? Infinity;
  return [...threads].sort((a, b) => (at(a) === at(b) ? a.created_at.localeCompare(b.created_at) : at(a) - at(b)));
}
