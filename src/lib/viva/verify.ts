import type { SupabaseClient } from "@supabase/supabase-js";
import type { Node } from "@tiptap/pm/model";
import type { Database } from "@/lib/database.types";
import { sameJson } from "@/lib/sync/json";
import { EMPTY_DOC, PaperError, applySteps, parseDoc } from "@/lib/sync/schema";
import { stepFetcher, stepPages, type FetchPage } from "@/lib/sync/steps";
import type { VivaData } from "./types";

const VERSIONS = 50; // contents fetched at once

/**
 * The database stores the text it is sent along with each edit, and can't check that the two agree.
 * This rebuilds one section from its edits and compares every saved text with it on the way.
 * Returns the labels of those that differ.
 */
export async function mismatches(fetchPage: FetchPage, saved: { label: string; step: number; content: unknown }[]): Promise<string[]> {
  const waiting = [...saved].sort((a, b) => a.step - b.step);
  const wrong: string[] = [];
  let doc: Node | null = parseDoc(EMPTY_DOC);
  let at = 0;
  const compare = () => {
    while (waiting.length && waiting[0].step <= at) {
      const { label, step, content } = waiting.shift()!;
      if (step !== at || !doc || !sameJson(doc.toJSON(), content)) wrong.push(label);
    }
  };
  compare();
  try {
    for await (const page of stepPages(fetchPage, 0)) {
      for (const { step, version } of page) {
        if (!waiting.length) return wrong;
        doc = applySteps(doc, [step]);
        at = version;
        compare();
      }
    }
  } catch (error) {
    if (!(error instanceof PaperError)) throw error;
  }
  return [...wrong, ...waiting.map(({ label }) => label)]; // no edits lead to these
}

/** Checks every section and version in a package. Throws if the records can't be read. */
export async function checkPaper(supabase: SupabaseClient<Database>, data: VivaData): Promise<string[]> {
  const contents = new Map<string, unknown>();
  const ids = data.versions.map((v) => v.id);
  for (let i = 0; i < ids.length; i += VERSIONS) {
    const { data: found, error } = await supabase.from("section_versions").select("id, content").in("id", ids.slice(i, i + VERSIONS));
    if (error) throw new Error(error.message);
    found.forEach((v) => contents.set(v.id, v.content));
  }
  const wrong: string[] = [];
  for (const section of data.sections) {
    wrong.push(
      ...(await mismatches(stepFetcher(supabase, section.id), [
        ...data.versions.filter((v) => v.section_id === section.id).map((v) => ({ label: `${section.title}, version ${v.number}`, step: v.step_version, content: contents.get(v.id) })),
        { label: `${section.title}, as it stands now`, step: section.version, content: section.content },
      ])),
    );
  }
  return wrong;
}
