import { describe, expect, it } from "vitest";
import { applySteps, parseDoc } from "@/lib/sync/schema";
import { diffRows, plainText, readsLike, reasonLabel, restoreStep } from "@/lib/versions";

const p = (text: string, marks?: object[]) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text, ...(marks && { marks }) }] } : {}) });
const doc = (...content: object[]) => parseDoc({ type: "doc", content });
const list = (...items: string[]) => ({ type: "bulletList", content: items.map((item) => ({ type: "listItem", content: [p(item)] })) });

describe("restoring", () => {
  const texts = {
    empty: doc(p("")),
    plain: doc(p("One two three."), p("Four five.")),
    changed: doc(p("One two and three."), p("Four five.")),
    bold: doc(p("One two three.", [{ type: "bold" }]), p("Four five.")),
    commented: doc(p("One two three.", [{ type: "comment", attrs: { id: "x" } }]), p("Four five.")),
    list: doc(list("One two three.", "Four five.")),
    nested: doc({ type: "blockquote", content: [p("One two three."), list("Four", "five.")] }),
    repeated: doc(p("aaaa"), p("aaaa"), p("aaaa")),
    fewer: doc(p("aaaa"), p("aa")),
    longer: doc(p("aaaaaaaa"), p("aaaa")),
  };

  it("turns any text into any other, exactly", () => {
    for (const a of Object.values(texts)) {
      for (const b of Object.values(texts)) {
        expect(applySteps(a, [JSON.parse(JSON.stringify(restoreStep(a, b)))]).toJSON()).toEqual(b.toJSON());
      }
    }
  });

  it("has the one form the database accepts", () => {
    expect(JSON.parse(JSON.stringify(restoreStep(texts.fewer, texts.plain)))).toEqual({
      stepType: "replace",
      from: 0,
      to: 10,
      slice: { content: [p("One two three."), p("Four five.")] },
    });
  });

  it("knows when there is nothing to restore", () => {
    expect(readsLike(texts.plain, texts.commented)).toBe(true);
    expect(readsLike(texts.plain, texts.bold)).toBe(false);
    expect(readsLike(texts.plain, texts.changed)).toBe(false);
  });
});

describe("diffRows", () => {
  const side = (rows: ReturnType<typeof diffRows>, name: "before" | "after") => rows.map((row) => row[name].map((part) => part.text).join(""));

  it("puts matching paragraphs in one row and marks the changed ones", () => {
    const rows = diffRows("Same.\nWe met weekly.\nEnd.", "Same.\nWe met every week.\nEnd.");
    expect(side(rows, "before")).toEqual(["Same.", "We met weekly.", "End."]);
    expect(side(rows, "after")).toEqual(["Same.", "We met every week.", "End."]);
    expect(rows.map((row) => row.changed)).toEqual([false, true, false]);
  });

  it("loses no words when paragraphs come and go", () => {
    const [before, after] = ["A one.\nB two.\nC three.", "A one.\nC three.\nD four.\nE five."];
    const rows = diffRows(before, after);
    const words = (lines: string[]) => lines.join("\n").match(/\S+/g);
    expect(words(side(rows, "before"))).toEqual(before.match(/\S+/g));
    expect(words(side(rows, "after"))).toEqual(after.match(/\S+/g));
  });

  it("handles an empty side", () => {
    expect(diffRows("", "New.")).toEqual([{ before: [], after: [{ op: "added", text: "New." }], changed: true }]);
    expect(diffRows("", "")).toEqual([]);
  });
});

it("reads a document as one line per paragraph", () => {
  expect(plainText(doc(p("One"), list("two", "three")))).toBe("One\ntwo\nthree");
});

it("says why a version was saved", () => {
  expect(reasonLabel("status", "ready_for_review")).toBe("Changed to ready for review");
  expect(reasonLabel("restore", "drafting", 2)).toBe("Restored from version 2");
});
