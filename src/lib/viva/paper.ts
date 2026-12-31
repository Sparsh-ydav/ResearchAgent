import type { Json } from "@/lib/database.types";
import { safeHref } from "@/lib/sources";
import { normalizeLink } from "@/lib/sections";
import { isObject } from "@/lib/sync/json";

export type Mark = { bold?: boolean; italic?: boolean; link?: string };
export type TextRun = Mark & { text: string };
/** One paragraph or heading, flattened out of the lists and quotes around it. */
export type Block = {
  heading?: 2 | 3;
  runs: TextRun[];
  /** Levels of lists and quotes it is inside. */
  indent: number;
  /** Which of those levels are quotes. */
  quotes: number[];
  /** "•" or "3.", on the first block of a list item. */
  marker?: string;
};

const MAX_INDENT = 8;
/** Real text is nested a few levels deep. Thousands of levels would crash the export. */
const MAX_DEPTH = 200;

/** Stored content with anything nested absurdly deep left out, and a note in its place. */
export function limitDepth(content: Json): Json {
  let depth = 0;
  let level: Json[] = [content];
  while (level.length && depth <= MAX_DEPTH) {
    level = level.flatMap((node) => (node && typeof node === "object" ? (Object.values(node).filter(Boolean) as Json[]) : []));
    depth++;
  }
  if (!level.length) return content;
  const copy = (node: Json, left: number): Json => {
    if (!node || typeof node !== "object") return node;
    if (!left) return { type: "omitted", reason: "nested too deeply" };
    return Array.isArray(node) ? node.map((n) => copy(n, left - 1)) : Object.fromEntries(Object.entries(node).map(([k, v]) => [k, copy(v ?? null, left - 1)]));
  };
  return copy(content, MAX_DEPTH);
}

function linkOf(href: unknown): string | null {
  if (typeof href !== "string") return null;
  return safeHref(href) ?? (/^mailto:/i.test(href) && normalizeLink(href) ? encodeURI(href) : null);
}

/** Bold, italic and links. Comment and suggestion marks aren't part of the paper. */
function readMarks(marks: unknown): Mark {
  const out: Mark = {};
  for (const mark of Array.isArray(marks) ? marks : []) {
    if (!isObject(mark)) continue;
    if (mark.type === "bold") out.bold = true;
    if (mark.type === "italic") out.italic = true;
    const link = mark.type === "link" && isObject(mark.attrs) ? linkOf(mark.attrs.href) : null;
    if (link) out.link = link;
  }
  return out;
}

const sameMarks = (a: Mark, b: Mark) => a.bold === b.bold && a.italic === b.italic && a.link === b.link;

/**
 * The stored text of a section as blocks to print. The stored JSON may be malformed, since a student
 * can call the database directly: unknown nodes are read for the text inside them.
 */
export function readPaper(content: unknown): Block[] {
  const blocks: Block[] = [];
  let marker: string | undefined;

  function inline(nodes: unknown[], runs: TextRun[], depth: number) {
    for (const node of nodes) {
      if (!isObject(node) || depth > MAX_DEPTH) continue;
      if (Array.isArray(node.content)) inline(node.content, runs, depth + 1);
      const text = node.type === "hardBreak" ? "\n" : typeof node.text === "string" ? node.text : "";
      if (!text) continue;
      const marks = readMarks(node.marks);
      const last = runs.at(-1);
      if (last && sameMarks(last, marks)) last.text += text;
      else runs.push({ text, ...marks });
    }
  }

  function walk(node: unknown, indent: number, quotes: number[], depth: number) {
    if (!isObject(node) || depth > MAX_DEPTH) return;
    const children = Array.isArray(node.content) ? node.content : [];
    const inner = Math.min(indent + 1, MAX_INDENT);

    if (node.type === "bulletList" || node.type === "orderedList") {
      const start = isObject(node.attrs) && Number.isSafeInteger(node.attrs.start) ? Number(node.attrs.start) : 1;
      children.forEach((item, i) => {
        marker = node.type === "bulletList" ? "•" : `${start + i}.`;
        walk(item, inner, quotes, depth + 1);
        marker = undefined;
      });
    } else if (node.type === "blockquote") {
      children.forEach((child) => walk(child, inner, [...quotes, inner], depth + 1));
    } else if (children.some((child) => isObject(child) && (typeof child.text === "string" || child.type === "hardBreak"))) {
      const runs: TextRun[] = [];
      inline(children, runs, depth);
      if (!runs.some((run) => run.text.trim())) return;
      const level = node.type === "heading" ? (isObject(node.attrs) && node.attrs.level === 3 ? 3 : 2) : undefined;
      blocks.push({ ...(level && { heading: level }), runs, indent, quotes, ...(marker && { marker }) });
      marker = undefined;
    } else {
      children.forEach((child) => walk(child, indent, quotes, depth + 1));
    }
  }

  walk(content, 0, [], 0);
  return blocks;
}
