import { describe, expect, it } from "vitest";
import { diffWords } from "@/lib/diff";

const show = (before: string, after: string) =>
  diffWords(before, after)
    .map((p) => (p.op === "same" ? p.text : p.op === "added" ? `{+${p.text}+}` : `[-${p.text}-]`))
    .join("");

function expectExact(before: string, after: string) {
  const parts = diffWords(before, after);
  expect(parts.filter((p) => p.op !== "removed").map((p) => p.text).join("") === after).toBe(true);
  expect(parts.filter((p) => p.op !== "added").map((p) => p.text).join("") === before).toBe(true);
  parts.forEach((p, i) => expect(p.text !== "" && p.op !== parts[i - 1]?.op).toBe(true));
  return parts;
}

/** Repeatable "random" numbers. */
function random(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

describe("diffWords", () => {
  it.each([
    ["", "", ""],
    ["", "new", "{+new+}"],
    ["old", "", "[-old-]"],
    ["same", "same", "same"],
    ["The cat sat.", "The dog sat.", "The [-cat-]{+dog+} sat."],
    ["It is very dry.", "It is dry.", "It is [-very -]dry."],
    ["Soil is dry", "Soil is dry, and warm", "Soil is dry{+, and warm+}"],
    ["due to the fact that it rained", "because it rained", "[-due to the fact that-]{+because+} it rained"],
    ["研究方法", "研究新方法", "研究{+新+}方法"],
  ])("%j to %j", (before, after, shown) => {
    expect(show(before, after)).toBe(shown);
    expectExact(before, after);
  });

  it("gives back both texts exactly, whatever they hold", () => {
    const next = random(7);
    const bits = ["a", "b", "The", " ", "  ", "\n", ".", "é", "e\u0301", "\u{1F9EA}", "\ud800", "10%", "漢", "_"];
    const text = () => Array.from({ length: Math.floor(next() * 30) }, () => bits[Math.floor(next() * bits.length)]).join("");
    for (let i = 0; i < 2000; i++) expectExact(text(), text());
  });

  it("is fast on long texts", () => {
    const next = random(3);
    const words = Array.from({ length: 10_000 }, () => `w${Math.floor(next() ** 3 * 6000)}`);
    const edited = words.flatMap((w, i) => (i % 50 === 7 ? [] : i % 41 === 3 ? ["new", w] : [w]));
    const rewritten = Array.from({ length: 10_000 }, () => `w${Math.floor(next() ** 3 * 6000)}`);
    const repeated = Array.from({ length: 10_000 }, (_, i) => (i % 3 ? "and" : "or"));
    const start = performance.now();
    const parts = expectExact(words.join(" "), edited.join(" "));
    expectExact(words.join(" "), rewritten.join(" "));
    expectExact(repeated.join(" "), repeated.map((w, i) => (i % 97 ? w : "nor")).join(" "));
    expectExact(words.join(" "), "");
    expect(performance.now() - start).toBeLessThan(3000);
    // Mostly recognised as unchanged, not given up on.
    expect(parts.filter((p) => p.op === "same").reduce((n, p) => n + p.text.length, 0)).toBeGreaterThan(words.join(" ").length * 0.9);
  });
});
