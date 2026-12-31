import { Fragment, Slice, type Node } from "@tiptap/pm/model";
import { ReplaceStep } from "@tiptap/pm/transform";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, SuggestionKind } from "@/lib/database.types";
import { everyRow } from "@/lib/comments";
import { diffWords } from "@/lib/diff";
import { anchoredPassages, type Passage, type Range } from "@/lib/sync/marks";

export const SUGGESTION_KINDS: Record<SuggestionKind, string> = {
  clarity: "Improve clarity",
  grammar: "Fix grammar",
  tighten: "Tighten",
};

/** What request_ai_suggestion() accepts. */
export const MAX_PASSAGE = 4000;
export const MAX_NOTE = 2000;

export type Decision = Database["public"]["Tables"]["ai_suggestion_decisions"]["Row"];
export type Suggestion = Database["public"]["Tables"]["ai_suggestions"]["Row"] & { decision: Decision | null };

const IDS = 100; // ids in one address

/** A section's suggestions with their outcomes, oldest first. Null if they can't be loaded. */
export async function loadSuggestions(supabase: SupabaseClient<Database>, sectionId: string): Promise<Suggestion[] | null> {
  const data = await everyRow((from, to) =>
    supabase.from("ai_suggestions").select("*").eq("section_id", sectionId).order("created_at").order("id").range(from, to),
  );
  if (!data) return null;
  const decisions = new Map<string, Decision>();
  for (let i = 0; i < data.length; i += IDS) {
    const ids = data.slice(i, i + IDS).map((s) => s.id);
    const page = await supabase.from("ai_suggestion_decisions").select("*").in("suggestion_id", ids);
    if (page.error) return null;
    page.data.forEach((d) => decisions.set(d.suggestion_id, d));
  }
  return data.map((s) => ({ ...s, decision: decisions.get(s.id) ?? null }));
}

/** Why this selection can't be sent, or null if it can. */
export function passageProblem(doc: Node, { from, to }: Range): string | null {
  const start = doc.resolve(from);
  if (!start.sameParent(doc.resolve(to))) return "Select text within one paragraph.";
  let onlyText = true;
  doc.nodesBetween(from, to, (node) => {
    if (node.isInline && !node.isText) onlyText = false;
  });
  if (!onlyText) return "Select text without a line break in it.";
  if (to - from > MAX_PASSAGE) return `Select at most ${MAX_PASSAGE.toLocaleString("en-GB")} characters.`;
  return null;
}

/** The passage a suggestion is about, or null if its words have changed since. */
export function unchangedPassage(doc: Node, suggestion: { id: string; original: string }): Passage | null {
  const parts = anchoredPassages(doc, "suggestion").get(suggestion.id);
  return parts?.length === 1 && parts[0].text === suggestion.original ? parts[0] : null;
}

/**
 * The edit that puts a suggestion in place of its original, or null if the original has changed.
 * Words that stay keep their formatting and comments; new words take those of the words they replace.
 */
export function approvalStep(doc: Node, suggestion: { id: string; original: string; suggested: string }): ReplaceStep | null {
  const passage = unchangedPassage(doc, suggestion);
  if (!passage) return null;
  const parent = doc.resolve(passage.from).parent;
  const start = doc.resolve(passage.from).start();

  const nodes: Node[] = [];
  let at = passage.from;
  let replaced: Node | null = null;
  // Words added between others take only the marks that both neighbours have.
  const between = () => {
    const before = at > passage.from ? doc.nodeAt(at - 1) : null;
    const after = at < passage.to ? doc.nodeAt(at) : null;
    return (before ?? after)!.marks.filter((mark) => !before || !after || mark.isInSet(after.marks));
  };
  for (const { op, text } of diffWords(suggestion.original, suggestion.suggested)) {
    if (op === "added") {
      nodes.push(doc.type.schema.text(text, replaced ? replaced.marks : between()));
      replaced = null;
      continue;
    }
    replaced = op === "removed" ? doc.nodeAt(at) : null;
    if (op === "same") parent.slice(at - start, at - start + text.length).content.forEach((node) => void nodes.push(node));
    at += text.length;
  }
  return new ReplaceStep(passage.from, passage.to, new Slice(Fragment.fromArray(nodes), 0, 0));
}
