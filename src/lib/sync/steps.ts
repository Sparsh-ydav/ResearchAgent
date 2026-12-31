import type { SupabaseClient } from "@supabase/supabase-js";
import type { Node } from "@tiptap/pm/model";
import type { Database } from "@/lib/database.types";
import { EMPTY_DOC, PaperError, applySteps, parseDoc } from "./schema";

export type StepRow = { version: number; step: unknown; client_id: string };
/** The steps after a version, oldest first, up to some limit. */
export type FetchPage = (after: number, limit: number) => Promise<StepRow[]>;

// PostgREST returns at most 1000 rows, however many are asked for.
export const PAGE = 1000;

/** Every step after a version, page by page. */
export async function* stepPages(fetchPage: FetchPage, after: number): AsyncGenerator<StepRow[]> {
  for (;;) {
    const rows = await fetchPage(after, PAGE);
    if (rows.some((row, i) => row.version !== after + i + 1)) throw new PaperError(`Steps are missing after version ${after}`);
    if (rows.length) yield rows;
    if (rows.length < PAGE) return;
    after += rows.length;
  }
}

/** The document at `version`, rebuilt from the step log. Starts from `from`, or from the beginning. */
export async function replay(fetchPage: FetchPage, version: number, from: { doc: Node; version: number } = { doc: parseDoc(EMPTY_DOC), version: 0 }): Promise<Node> {
  let { doc, version: at } = from;
  if (at < version) {
    for await (const rows of stepPages(fetchPage, at)) {
      const wanted = rows.filter((row) => row.version <= version);
      doc = applySteps(doc, wanted.map((row) => row.step));
      at += wanted.length;
      if (at === version) break;
    }
  }
  if (at !== version) throw new PaperError(`The step log has no version ${version}`);
  return doc;
}

/** Reads the log as the signed-in user, in the browser or on the server. */
export function stepFetcher(supabase: SupabaseClient<Database>, sectionId: string): FetchPage {
  return async (after, limit) => {
    const { data, error } = await supabase
      .from("section_steps")
      .select("version, step, client_id")
      .eq("section_id", sectionId)
      .gt("version", after)
      .order("version")
      .limit(limit);
    if (error) throw new Error(error.message);
    return data;
  };
}
