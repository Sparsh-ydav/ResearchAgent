import { EditorState } from "@tiptap/pm/state";
import { Slice } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { cleanSlice, fits, flattenTables, storedSize } from "@/lib/sync/fits";
import { paperSchema, parseDoc } from "@/lib/sync/schema";

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const state = (...content: object[]) => EditorState.create({ doc: parseDoc({ type: "doc", content }) });
const paste = (from: EditorState, content: object[]) => from.tr.replaceWith(0, from.doc.content.size, paperSchema.nodeFromJSON({ type: "doc", content }).content);
const nested = (depth: number): object => (depth ? { type: "blockquote", content: [nested(depth - 1)] } : para("x"));

describe("fits", () => {
  const start = state(para("Start"));
  it.each([
    ["typing", [para("Start again")], true],
    ["a long chapter", Array.from({ length: 2000 }, () => para("A sentence of ordinary length for a thesis.")), true],
    ["29,000 one-letter lines, small to read but over 2 MB to store", Array.from({ length: 29_000 }, () => para("a")), false],
    ["more text than a section may have", [para("a".repeat(500_001))], false],
    ["quotes 12 deep", [nested(12), para("x".repeat(500))], true],
    ["quotes 40 deep", [nested(40), para("x".repeat(500))], false],
    ["a NUL character", [para("a\u0000b")], false],
    ["half an emoji", [para("a\ud83d")], false],
    ["a whole emoji", [para("a😀")], true],
  ])("%s", (_, content, ok) => expect(fits(paste(start, content), start.doc)).toBe(ok));

  it("always lets someone make a section smaller", () => {
    const big = state(para("a".repeat(500_010)));
    expect(fits(big.tr.delete(1, 5), big.doc)).toBe(true);
  });
});

it("measures JSON the way Postgres stores it", () => {
  expect(storedSize({ a: 1, b: ["é"] })).toBe(new TextEncoder().encode('{"a": 1, "b": ["é"]}').length + 0);
});

it("takes out pasted characters that can't be stored, and nothing else", () => {
  const slice = (text: string) => new Slice(paperSchema.nodeFromJSON({ type: "doc", content: [para(text)] }).content, 1, 1);
  const cleaned = cleanSlice(slice("one\u0000 \udc00two 😀"), paperSchema);
  expect(cleaned.content.textBetween(0, cleaned.content.size)).toBe("one two 😀");
  expect([cleaned.openStart, cleaned.openEnd]).toEqual([1, 1]);
  const fine = slice("fine 😀");
  expect(cleanSlice(fine, paperSchema)).toBe(fine);
});

it("keeps the cells of a pasted table apart", () => {
  expect(flattenTables('<table class="x"><tbody><tr><th>a</th>\n<td colspan="2">b</td></tr><tr><td>c</td></tr></tbody></table>').replace(/\s+/g, " ")).toBe(
    " <p> a | b </p><p> c </p> ",
  );
  expect(flattenTables("<p>no table</p>")).toBe("<p>no table</p>");
});
