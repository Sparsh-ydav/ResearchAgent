import { history, undo } from "@tiptap/pm/history";
import { Slice } from "@tiptap/pm/model";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { collab, receiveTransaction } from "prosemirror-collab";
import { describe, expect, it } from "vitest";
import { addAnchor, anchoredPassages, anchorsAt, dropAnchors, newAnchorId, trimRange } from "@/lib/sync/marks";
import { applySteps, parseDoc } from "@/lib/sync/schema";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const doc = (...paragraphs: string[]) => parseDoc({ type: "doc", content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });
const mark = (d: ReturnType<typeof doc>, from: number, to: number, id: string) => applySteps(d, addAnchor(d, { from, to }, "comment", id).map((s) => s.toJSON()));

describe("anchors", () => {
  it("overlap without replacing each other, and survive other formatting", () => {
    let d = mark(mark(doc("one two three"), 1, 8, A), 5, 14, B);
    d = applySteps(d, [{ stepType: "addMark", mark: { type: "bold" }, from: 3, to: 7 }]);
    expect(anchoredPassages(d, "comment").get(A)).toEqual([{ from: 1, to: 8, text: "one two" }]);
    expect(anchoredPassages(d, "comment").get(B)).toEqual([{ from: 5, to: 14, text: "two three" }]);
    expect(anchorsAt(d, 6, "comment").sort()).toEqual([A, B]);
    expect(anchorsAt(d, 2, "comment")).toEqual([A]);
  });

  it("don't take in text typed at their edges, but do inside", () => {
    let state = EditorState.create({ doc: mark(doc("one two"), 1, 4, A) });
    state = state.apply(state.tr.insertText("X", 4));
    state = state.apply(state.tr.insertText("Y", 1));
    expect(anchoredPassages(state.doc, "comment").get(A)![0].text).toBe("one");
    state = state.apply(state.tr.insertText("Z", 3));
    expect(anchoredPassages(state.doc, "comment").get(A)![0].text).toBe("oZne");
  });

  it("are left alone when their neighbour's typing is undone", () => {
    let state = EditorState.create({ doc: doc("one two"), plugins: [history(), collab({ clientID: "me" })] });
    const apply = (tr: Transaction) => void (state = state.apply(tr));
    apply(state.tr.insertText(" mine", 4));
    apply(receiveTransaction(state, [...state.tr.insertText(" mine", 4).steps], ["me"]));
    apply(receiveTransaction(state, addAnchor(state.doc, { from: 1, to: 4 }, "comment", A), ["other"]));
    undo(state, apply);
    expect(state.doc.textContent).toBe("one two");
    expect(anchoredPassages(state.doc, "comment").get(A)![0].text).toBe("one");
    expect(undo(state, apply)).toBe(false);
  });

  it("are dropped from a copy", () => {
    const d = mark(mark(doc("one two"), 1, 4, A), 1, 4, B);
    const kept = dropAnchors(new Slice(d.content, 1, 1), (_, id) => id === B);
    expect(kept.openStart).toBe(1);
    const pasted = parseDoc({ type: "doc", content: kept.content.toJSON() });
    expect([...anchoredPassages(pasted, "comment").keys()]).toEqual([B]);
    expect(pasted.textContent).toBe("one two");
  });

  it("have ids the database accepts", () => {
    expect(newAnchorId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newAnchorId()).not.toBe(newAnchorId());
  });
});

describe("trimRange", () => {
  it("leaves out spaces at the ends of a selection", () => {
    const d = doc(" one two ", "   ");
    expect(trimRange(d, { from: 1, to: 10 })).toEqual({ from: 2, to: 9 });
    expect(trimRange(d, { from: 5, to: 6 })).toBeNull();
    expect(trimRange(d, { from: 1, to: 1 })).toBeNull();
  });
});
