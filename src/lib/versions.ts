import { Slice, type Node } from "@tiptap/pm/model";
import { ReplaceStep, Transform } from "@tiptap/pm/transform";
import type { SectionStatus, VersionReason } from "@/lib/database.types";
import { diffWords, type DiffPart } from "@/lib/diff";
import { STATUS_LABELS } from "@/lib/sections";
import { ANCHORS } from "@/lib/sync/marks";

/** Why a version was saved. `restoredFrom` is the number of the version that was brought back. */
export function reasonLabel(reason: VersionReason, status: SectionStatus, restoredFrom?: number): string {
  switch (reason) {
    case "manual":
      return "Saved by the student";
    case "status":
      return `Changed to ${STATUS_LABELS[status].toLowerCase()}`;
    case "suggestion":
      return "AI suggestion approved";
    case "autosave":
      return "Saved automatically";
    case "restore":
      return restoredFrom ? `Restored from version ${restoredFrom}` : "Restored";
  }
}

/** The words of a document, one line per paragraph. */
export const plainText = (doc: Node) => doc.textBetween(0, doc.content.size, "\n", " ");

export type DiffRow = { before: DiffPart[]; after: DiffPart[]; changed: boolean };

/** Two texts side by side, with paragraphs that line up in the same row. */
export function diffRows(before: string, after: string): DiffRow[] {
  const rows: DiffRow[] = [{ before: [], after: [], changed: false }];
  for (const { op, text } of diffWords(before, after)) {
    const row = rows.at(-1)!;
    if (op === "same") {
      text.split("\n").forEach((line, i) => {
        if (i) rows.push({ before: [], after: [], changed: false });
        if (!line) return;
        rows.at(-1)!.before.push({ op, text: line });
        rows.at(-1)!.after.push({ op, text: line });
      });
    } else {
      row[op === "removed" ? "before" : "after"].push({ op, text });
      row.changed = true;
    }
  }
  return rows.filter((row) => row.before.length || row.after.length);
}

/** A document without its comment and suggestion marks. */
function withoutAnchors(doc: Node): Node {
  const tr = new Transform(doc);
  for (const name of ANCHORS) tr.removeMark(0, doc.content.size, doc.type.schema.marks[name]);
  return tr.doc;
}

/** Whether two texts read the same, formatting included. Comments and suggestions don't count. */
export const readsLike = (a: Node, b: Node) => withoutAnchors(a).eq(withoutAnchors(b));

/** The edit that brings back an older text: one step that replaces everything, the only one restore_section_version() takes. */
export const restoreStep = (current: Node, old: Node) => new ReplaceStep(0, current.content.size, new Slice(old.content, 0, 0));
