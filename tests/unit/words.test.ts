import { describe, expect, it } from "vitest";
import { countWords } from "@/lib/words";

const text = (value: string, ...marks: string[]) => ({ type: "text", text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...content: unknown[]) => ({ type: "paragraph", content });
const doc = (...content: unknown[]) => ({ type: "doc", content });

// Each expected number is what count_words() in the database answers for the same JSON.
const CASES: [string, unknown, number][] = [
  ["an empty document", doc({ type: "paragraph" }), 0],
  ["plain words", doc(p(text("  one two\tthree\n"))), 3],
  ["bold inside a word", doc(p(text("un"), text("believ", "bold"), text("able"))), 1],
  ["words in separate paragraphs", doc(p(text("one")), p(text("two"))), 2],
  ["a line break between words", doc(p(text("one"), { type: "hardBreak" }, text("two"))), 2],
  ["nested lists and quotes", doc({ type: "bulletList", content: [{ type: "listItem", content: [p(text("a b")), { type: "blockquote", content: [p(text("c"))] }] }] }), 3],
  ["punctuation and other scripts", doc(p(text("well-known, 3.5% — été 研究 🧪"))), 6],
  ["a no-break space", doc(p(text("a\u00a0b"))), 2],
  ["a narrow no-break space", doc(p(text("a\u202fb"))), 2],
  ["a zero-width no-break space", doc(p(text("a\ufeffb"))), 1],
  ["a zero-width space", doc(p(text("a\u200bb"))), 1],
  ["control characters that Postgres calls spaces", doc(p(text("a\u001cb\u0085c"))), 3],
  ["odd children", doc(p(text("a"), 5, null, { type: "text" }, text("b"))), 2],
  ["not a document", "one two", 0],
  ["content that isn't a list", { type: "doc", content: { type: "text", text: "a" } }, 0],
];

describe("countWords", () => {
  it.each(CASES)("counts %s", (_, content, words) => expect(countWords(content)).toBe(words));
});
