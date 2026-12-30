import { describe, expect, it } from "vitest";
import { MARK_NAMES, PALETTES, markForId } from "@/components/superui/inks";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(x: string, y: string) {
  const [hi, lo] = [luminance(x), luminance(y)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

describe("ink sets", () => {
  it.each(MARK_NAMES)("%s: ink reads on every other ink (WCAG AA 4.5:1)", (name) => {
    const { ink, ...rest } = PALETTES[name];
    for (const [key, colour] of Object.entries({ ...rest, stock: "#ffffff" })) {
      expect(contrast(ink, colour), `${name} ink on ${key}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("markForId", () => {
  it("is stable for an id and always a real mark", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(markForId(id)).toBe(markForId(id));
    expect(MARK_NAMES).toContain(markForId(id));
  });
  it("spreads ids across all eight marks, including near-identical ones", () => {
    const ids = Array.from({ length: 800 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const counts = MARK_NAMES.map((m) => ids.filter((id) => markForId(id) === m).length);
    expect(Math.min(...counts)).toBeGreaterThan(50);
  });
});
