import { describe, expect, it } from "vitest";
import { FIGURE_COUNT, H, PIGMENTS, W, figure, figureForId } from "@/components/superui/figures";

const kinds = Array.from({ length: FIGURE_COUNT }, (_, k) => k);

describe("figures", () => {
  it.each(kinds)("figure %i places every dot inside the box, at any size and seed", (kind) => {
    for (const [n, seed] of [[60, 1], [420, 1], [620, 997], [5000, 1]]) {
      const d = figure(kind, n, seed);
      for (let i = 0; i < n; i++) {
        expect(d.r[i], `n=${n} dot ${i} drawn`).toBeGreaterThan(0);
        if (d.x[i] < 0 || d.x[i] > W || d.y[i] < 0 || d.y[i] > H) throw new Error(`n=${n} seed=${seed}: dot ${i} at ${d.x[i]},${d.y[i]}`);
      }
    }
  });

  it("draws the same figure every time for the same seed", () => {
    for (const kind of kinds) expect(figure(kind, 300, 5)).toEqual(figure(kind, 300, 5));
  });

  it("gives each project a stable figure, spread across all kinds", () => {
    const ids = Array.from({ length: 800 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(figureForId(ids[0])).toEqual(figureForId(ids[0]));
    const counts = kinds.map((k) => ids.filter((id) => figureForId(id).kind === k).length);
    expect(Math.min(...counts)).toBeGreaterThan(50);
  });
});

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("text colours", () => {
  const [ground, ink, stock] = ["#e8edf3", PIGMENTS[4], "#ffffff"];
  it.each([
    ["ink on page", ink, ground],
    ["ink on plate", ink, stock],
    ["ink on the marked year", ink, PIGMENTS[2]],
    ["link hover blue on page", PIGMENTS[0], ground],
    ["button hover", stock, PIGMENTS[0]],
    ["forged red on ink", "#ff6a55", ink],
  ])("%s clears 4.5:1", (_, a, b) => expect(contrast(a, b)).toBeGreaterThanOrEqual(4.5));
});
