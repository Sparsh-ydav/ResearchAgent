import { describe, expect, it } from "vitest";
import { approvalStep, passageProblem, unchangedPassage } from "@/lib/suggestions";
import { addAnchor, anchoredPassages, removeAnchor } from "@/lib/sync/marks";
import { applySteps, checkDoc, parseDoc } from "@/lib/sync/schema";

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COMMENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
type Doc = ReturnType<typeof parseDoc>;

const doc = (...texts: string[]) => parseDoc({ type: "doc", content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });
const at = (d: Doc, words: string) => {
  const from = d.textBetween(0, d.content.size, "\0", "\0").indexOf(words) + 1;
  return { from, to: from + words.length };
};
const run = (d: Doc, steps: { toJSON(): unknown }[]) => applySteps(d, steps.map((s) => s.toJSON()));
const suggest = (d: Doc, original: string) => run(d, addAnchor(d, at(d, original), "suggestion", ID));
const bold = (d: Doc, words: string) => applySteps(d, [{ stepType: "addMark", mark: { type: "bold" }, ...at(d, words) }]);

function approve(d: Doc, original: string, suggested: string) {
  const step = approvalStep(d, { id: ID, original, suggested });
  if (!step) return null;
  const next = run(d, [step]);
  checkDoc(next);
  return next;
}
const marksOn = (d: Doc, words: string) => {
  const names = new Set<string>();
  d.nodesBetween(at(d, words).from, at(d, words).to, (node) => node.marks.forEach((m) => names.add(m.type.name)));
  return [...names].sort();
};

describe("approvalStep", () => {
  it("replaces exactly the original words", () => {
    const original = "the soil is actually very dry";
    const next = approve(suggest(doc("We say the soil is actually very dry here."), original), original, "the soil is dry")!;
    expect(next.textContent).toBe("We say the soil is dry here.");
    expect(anchoredPassages(next, "suggestion").get(ID)!.map((p) => p.text)).toEqual(["the soil is dry"]);
  });

  it("keeps formatting and comments on words that stay, and passes them on to words that replace them", () => {
    let d = bold(doc("Fungi recover quick after rain."), "quick");
    d = run(d, addAnchor(d, at(d, "Fungi"), "comment", COMMENT));
    const next = approve(suggest(d, "Fungi recover quick after rain"), "Fungi recover quick after rain", "Fungi often recover quickly after rain")!;
    expect(next.textContent).toBe("Fungi often recover quickly after rain.");
    expect(marksOn(next, "Fungi")).toEqual(["comment", "suggestion"]);
    expect(marksOn(next, "often")).toEqual(["suggestion"]);
    expect(marksOn(next, "quickly")).toEqual(["bold", "suggestion"]);
    expect(marksOn(next, " after rain")).toEqual(["suggestion"]);
  });

  it("puts in only pieces of the suggested words, as the database requires", () => {
    const original = "one two three";
    const suggested = "one 2 three four";
    const step = approvalStep(suggest(bold(doc(original), "two"), original), { id: ID, original, suggested })!;
    step.slice.content.forEach((node) => expect(suggested).toContain(node.text));
    expect(step.slice.content.textBetween(0, step.slice.content.size)).toBe(suggested);
  });

  it("copes with a complete rewrite, and with words added at either end", () => {
    for (const suggested of ["Something else entirely", "In short, one two", "one two."]) {
      expect(approve(suggest(doc("one two"), "one two"), "one two", suggested)!.textContent).toBe(suggested);
    }
  });

  it("refuses when the original has changed", () => {
    const d = suggest(doc("one two three"), "one two");
    const typed = applySteps(d, [{ stepType: "replace", from: 3, to: 3, slice: { content: [{ type: "text", text: "X", marks: [{ type: "suggestion", attrs: { id: ID } }] }] } }]);
    const pasted = applySteps(d, [{ stepType: "replace", from: 3, to: 3, slice: { content: [{ type: "text", text: "X" }] } }]);
    const split = applySteps(d, [{ stepType: "replace", from: 4, to: 4, slice: { content: [{ type: "paragraph" }, { type: "paragraph" }], openStart: 1, openEnd: 1 } }]);
    const deleted = applySteps(d, [{ stepType: "replace", from: 1, to: 8 }]);
    for (const changed of [typed, pasted, split, deleted, doc("one two three")]) {
      expect(unchangedPassage(changed, { id: ID, original: "one two" })).toBeNull();
      expect(approve(changed, "one two", "1 2")).toBeNull();
    }
    expect(unchangedPassage(bold(d, "two"), { id: ID, original: "one two" })).not.toBeNull();
  });
});

describe("asking", () => {
  it("takes text from one paragraph only", () => {
    const d = parseDoc({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a b" }, { type: "hardBreak" }, { type: "text", text: "c" }] }, { type: "paragraph", content: [{ type: "text", text: "x".repeat(4001) }] }] });
    expect(passageProblem(d, { from: 1, to: 4 })).toBeNull();
    expect(passageProblem(d, { from: 1, to: 6 })).toMatch(/line break/);
    expect(passageProblem(d, { from: 1, to: 9 })).toMatch(/one paragraph/);
    expect(passageProblem(d, { from: 8, to: 4009 })).toMatch(/4,000/);
  });

  it("can take its mark off again", () => {
    const d = suggest(bold(doc("one two three"), "two"), "one two three");
    expect(run(d, removeAnchor(d, "suggestion", ID)).eq(bold(doc("one two three"), "two"))).toBe(true);
  });
});
