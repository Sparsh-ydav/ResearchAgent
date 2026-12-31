import { Slice, type Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { Json } from "@/lib/database.types";
import { isObject } from "./json";

/** Characters Postgres can't store: NUL, and half of a pair such as an emoji. */
const UNSTORABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Keeps one section well inside what the database accepts: 2 MB as JSON, and 60 levels deep. */
export const MAX_LENGTH = 500_000;
const MAX_BYTES = 1_700_000;
const MAX_DEPTH = 24;
/** Measuring a whole document takes a few milliseconds, so it's only done after a change this big. */
const BIG_CHANGE = 400;

/** The size of a value as Postgres writes it, with a space after each comma and colon. */
export function storedSize(value: unknown): number {
  const text = JSON.stringify(value);
  return new TextEncoder().encode(text).length + (text.match(/[,:]/g)?.length ?? 0);
}

function depth(node: Node): number {
  let deepest = 0;
  node.forEach((child) => void (deepest = Math.max(deepest, depth(child))));
  return deepest + 1;
}

/**
 * Whether the database would take this edit. One it refuses would block every later one, because
 * edits are sent in order.
 */
export function fits(tr: Transaction, before: Node): boolean {
  const grown = tr.doc.content.size - before.content.size;
  if (tr.doc.content.size > MAX_LENGTH && grown > 0) return false;
  if (tr.selection.$from.depth > MAX_DEPTH && grown >= 0) return false;
  if (tr.steps.some((step) => hasUnstorable(step.toJSON() as Json))) return false;
  if (grown < BIG_CHANGE) return true;
  return depth(tr.doc) <= MAX_DEPTH && storedSize(tr.doc.toJSON()) <= MAX_BYTES && tr.steps.every((step) => storedSize(step.toJSON()) <= MAX_BYTES);
}

function hasUnstorable(value: unknown): boolean {
  if (typeof value === "string") return value.search(UNSTORABLE) >= 0;
  if (Array.isArray(value)) return value.some(hasUnstorable);
  return isObject(value) && Object.values(value).some(hasUnstorable);
}

function clean(value: unknown): unknown {
  if (typeof value === "string") return value.replace(UNSTORABLE, "");
  if (Array.isArray(value)) return value.map(clean).filter((v) => !(isObject(v) && v.type === "text" && v.text === ""));
  return isObject(value) ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)])) : value;
}

/** Pasted content without characters that can't be stored. */
export function cleanSlice(slice: Slice, schema: Node["type"]["schema"]): Slice {
  const json = slice.toJSON() as unknown;
  return json && hasUnstorable(json) ? Slice.fromJSON(schema, clean(json) as object) : slice;
}

/** The editor has no tables. Each row becomes a paragraph, with | between its cells. */
export function flattenTables(html: string): string {
  if (!/<table/i.test(html)) return html;
  return html
    .replace(/<\/t[dh]>(?=\s*(?:<!--.*?-->\s*)*<t[dh][\s>])/gi, " | ")
    .replace(/<\/?t[dh](?:\s[^>]*)?>/gi, " ")
    .replace(/<tr(?:\s[^>]*)?>/gi, "<p>")
    .replace(/<\/tr>/gi, "</p>")
    .replace(/<\/?(?:table|tbody|thead|tfoot|colgroup|col)(?:\s[^>]*)?>/gi, " ");
}
