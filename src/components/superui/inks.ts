import type { CSSProperties } from "react";

/**
 * The visual kit: eight proofreader's marks, eight ink sets, and the tiled wall made from them.
 * Every mark is one stroke width in a 100×100 box so any mark can swap for any other.
 */

export const MARKS = {
  pilcrow: "M54 92V16M76 92V8M86 16H42a19 19 0 0 0 0 38H54",
  caret: "M12 80L50 22L88 80",
  quote: "M16 74C34 66 38 52 38 24H18V46H38M60 74C78 66 82 52 82 24H62V46H82",
  transpose: "M8 78V50A21 21 0 0 1 50 50A21 21 0 0 0 92 50V22",
  space: "M36 8V92M66 8V92M8 36H92M8 66H92",
  dele: "M8 86C44 86 84 62 74 28C66 4 32 14 40 38C48 60 78 58 94 44",
  stet: "M8 34H92M10 72H26M42 72H58M74 72H90",
  query: "M28 36A22 22 0 1 1 60 54C52 59 50 62 50 70M50 80V95",
} as const;

export type MarkName = keyof typeof MARKS;

export type Palette = { ground: string; tone: string; a: string; b: string; ink: string };

/** Four inks plus one tint. `ink` clears 4.5:1 on every other colour (tests/unit/palettes.test.ts). */
export const PALETTES: Record<MarkName, Palette> = {
  pilcrow: { ground: "#ff5038", tone: "#ff7a5c", a: "#ffc914", b: "#86d2ff", ink: "#220a2e" },
  caret: { ground: "#ffc400", tone: "#ffd84d", a: "#ff6a94", b: "#38cdb4", ink: "#1c1240" },
  quote: { ground: "#16bd93", tone: "#4fd3b0", a: "#ffe14a", b: "#ff9068", ink: "#0a1b33" },
  transpose: { ground: "#4caaff", tone: "#7dc2ff", a: "#ffe04d", b: "#ff8163", ink: "#110d3a" },
  space: { ground: "#ff7fb2", tone: "#ffa3c8", a: "#c9f24b", b: "#5cc6ff", ink: "#2a0934" },
  dele: { ground: "#a898ff", tone: "#c0b4ff", a: "#ff9544", b: "#bdf25f", ink: "#170e3d" },
  stet: { ground: "#b6e42c", tone: "#cdf066", a: "#ff78a4", b: "#5fbcff", ink: "#0e2032" },
  query: { ground: "#ff982b", tone: "#ffb45f", a: "#5bd3e3", b: "#ffe968", ink: "#2b0d22" },
};

export const MARK_NAMES = Object.keys(MARKS) as MarkName[];

export function paletteVars(name: MarkName): CSSProperties {
  const p = PALETTES[name];
  return {
    "--c-ground": p.ground,
    "--c-tone": p.tone,
    "--c-a": p.a,
    "--c-b": p.b,
    "--c-ink": p.ink,
  } as CSSProperties;
}

/** Gives each project a stable mark and ink set, derived from its id. */
export function markForId(id: string): MarkName {
  // FNV-1a, folded so the low bits (all that `% 8` sees) depend on the whole id.
  let h = 0x811c9dc5;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  h = (h ^ (h >>> 16) ^ (h >>> 8)) >>> 0;
  return MARK_NAMES[h % MARK_NAMES.length];
}
