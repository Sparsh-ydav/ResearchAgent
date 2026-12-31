import type { Node, Slice } from "@tiptap/pm/model";
import { Fragment, Slice as PmSlice } from "@tiptap/pm/model";
import { Transform, type Step } from "@tiptap/pm/transform";

/** The marks that tie a passage to something outside the text. */
export type AnchorName = "comment" | "suggestion";
export const ANCHORS: readonly string[] = ["comment", "suggestion"] satisfies AnchorName[];

/** A new id. crypto.randomUUID() would need https. */
export function newAnchorId(): string {
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b, i) => (i === 6 ? (b & 15) | 64 : i === 8 ? (b & 63) | 128 : b).toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

export type Range = { from: number; to: number };
export type Passage = Range & { text: string };

/** Every anchored passage of one kind, by id. A passage has several parts if text was pasted into it. */
export function anchoredPassages(doc: Node, name: AnchorName): Map<string, Passage[]> {
  const found = new Map<string, Passage[]>();
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      const id: unknown = mark.attrs.id;
      if (mark.type.name !== name || typeof id !== "string") continue;
      const parts = found.get(id) ?? [];
      const last = parts.at(-1);
      if (last?.to === pos) {
        last.to += node.nodeSize;
        last.text += node.text;
      } else parts.push({ from: pos, to: pos + node.nodeSize, text: node.text! });
      found.set(id, parts);
    }
  });
  return found;
}

/** The ids anchored at a position, innermost last. */
export function anchorsAt(doc: Node, pos: number, name: AnchorName): string[] {
  const at = doc.resolve(pos);
  const marks = [...(at.nodeAfter?.marks ?? []), ...(at.nodeBefore?.marks ?? [])];
  return [...new Set(marks.filter((m) => m.type.name === name && typeof m.attrs.id === "string").map((m) => String(m.attrs.id)))];
}

/** A selection without the spaces at its ends, or null if it has no words. */
export function trimRange(doc: Node, { from, to }: Range): Range | null {
  let first = -1;
  let last = -1;
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return;
    for (let i = Math.max(from - pos, 0); i < Math.min(to - pos, node.nodeSize); i++) {
      if (!node.text![i].trim()) continue;
      if (first < 0) first = pos + i;
      last = pos + i + 1;
    }
  });
  return first < 0 ? null : { from: first, to: last };
}

export function addAnchor(doc: Node, range: Range, name: AnchorName, id: string): Step[] {
  return new Transform(doc).addMark(range.from, range.to, doc.type.schema.marks[name].create({ id })).steps;
}

export function removeAnchor(doc: Node, name: AnchorName, id: string): Step[] {
  const tr = new Transform(doc);
  for (const { from, to } of anchoredPassages(doc, name).get(id) ?? []) tr.removeMark(from, to, doc.type.schema.marks[name].create({ id }));
  return tr.steps;
}

/** A pasted passage without the anchors that `keep` turns down, so that no id is ever in two places. */
export function dropAnchors(slice: Slice, keep: (name: AnchorName, id: unknown) => boolean): Slice {
  const clean = (fragment: Fragment): Fragment => {
    const nodes: Node[] = [];
    fragment.forEach((node) => {
      const marks = node.marks.filter((m) => !ANCHORS.includes(m.type.name) || keep(m.type.name as AnchorName, m.attrs.id));
      nodes.push((node.isText ? node : node.copy(clean(node.content))).mark(marks));
    });
    return Fragment.fromArray(nodes);
  };
  return new PmSlice(clean(slice.content), slice.openStart, slice.openEnd);
}
