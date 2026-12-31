import { isObject } from "@/lib/sync/json";

/** What Postgres calls a space. JavaScript's \s differs: it has U+FEFF and lacks U+001C to U+001F and U+0085. */
const WORD = /[^\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g;

/**
 * Words in a Tiptap document, counted exactly like count_words() in the database: runs of non-space
 * characters per block of text, so bold inside a word doesn't split it and a line break does.
 */
export function countWords(node: unknown): number {
  if (Array.isArray(node)) return node.reduce((sum: number, child) => sum + countWords(child), 0);
  if (!isObject(node)) return 0;

  let words = 0;
  const { content } = node;
  if (Array.isArray(content) && content.some((child) => isObject(child) && child.type === "text")) {
    const text = content.map((child) => (isObject(child) ? String(child.text ?? " ") : " ")).join("");
    words = text.match(WORD)?.length ?? 0;
  }
  return Object.values(node).reduce((sum: number, child) => sum + countWords(child), words);
}
