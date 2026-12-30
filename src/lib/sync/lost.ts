import type { Node } from "@tiptap/pm/model";
import type { Mapping, Step } from "@tiptap/pm/transform";
import { isObject } from "./json";

type Range = { from: number; to: number };

/** Where the text added by these steps now is, in the document after the last of them. */
function addedRanges(steps: readonly Step[]): Range[] {
  let ranges: Range[] = [];
  for (const step of steps) {
    const map = step.getMap();
    ranges = ranges.map((r) => ({ from: map.map(r.from, 1), to: map.map(r.to, -1) })).filter((r) => r.from < r.to);
    map.forEach((_from, _to, from, to) => {
      if (from < to) ranges.push({ from, to });
    });
  }
  ranges.sort((a, b) => a.from - b.from);
  return ranges.reduce<Range[]>((merged, r) => {
    const last = merged.at(-1);
    if (last && r.from <= last.to) last.to = Math.max(last.to, r.to);
    else merged.push({ ...r });
    return merged;
  }, []);
}

/**
 * Text that `unsent` steps added to `doc` and that is gone after `mapping`, one line per place.
 * The mapping must be the one from rebasing, which links each replayed step to its original.
 */
export function lostText(doc: Node, unsent: readonly Step[], mapping: Mapping): string {
  const lines: string[] = [];
  for (const { from, to } of addedRanges(unsent)) {
    doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isTextblock) return;
      let line = "";
      node.descendants((child, offset) => {
        const at = pos + 1 + offset;
        for (let i = Math.max(from - at, 0); i < Math.min(to - at, child.nodeSize); i++) {
          if (mapping.map(at + i, 1) < mapping.map(at + i + 1, -1)) continue;
          line += child.isText ? child.text![i] : " ";
        }
      });
      if (line.trim()) lines.push(line.trim());
      return false;
    });
  }
  return lines.join("\n");
}

/** All text inside steps that can no longer be read as steps, so it can still be offered back. */
export function textInSteps(value: unknown): string {
  if (Array.isArray(value)) return value.map(textInSteps).join("");
  if (!isObject(value)) return "";
  return (typeof value.text === "string" ? value.text : "") + textInSteps(value.content) + textInSteps(value.slice);
}
