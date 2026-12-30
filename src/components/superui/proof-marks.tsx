import { useId } from "react";
import { MARKS, type MarkName } from "./inks";

export { MARK_NAMES, PALETTES, markForId, paletteVars, type MarkName, type Palette } from "./inks";

export function Mark({ name, className, width = 15 }: { name: MarkName; className?: string; width?: number }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <path d={MARKS[name]} fill="none" stroke="currentColor" strokeWidth={width} pathLength={1} className="su-stroke" />
    </svg>
  );
}

const INKS = [
  ["var(--c-a)", "var(--c-ink)"],
  ["var(--c-ground)", "var(--c-ink)"],
  ["var(--c-b)", "var(--c-ink)"],
  ["var(--c-ink)", "var(--c-a)"],
  ["var(--c-tone)", "var(--c-ink)"],
  ["var(--c-ink)", "var(--c-b)"],
] as const;

/**
 * A wall of one mark. `loud` tiles it in every ink; `tone` prints it in the tint on the ground,
 * for use behind type.
 */
export function MarkWall({
  name,
  cell = 72,
  variant = "loud",
  className,
}: {
  name: MarkName;
  cell?: number;
  variant?: "loud" | "tone";
  className?: string;
}) {
  const id = `mw${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const n = variant === "loud" ? 6 : 2;
  const cells = Array.from({ length: n * n }, (_, i) => ({ x: i % n, y: Math.floor(i / n) }));
  return (
    <svg className={className} aria-hidden="true" focusable="false" width="100%" height="100%">
      <defs>
        <pattern id={id} width={n * cell} height={n * cell} patternUnits="userSpaceOnUse">
          {cells.map(({ x, y }) => {
            const [bg, fg] = variant === "loud" ? INKS[(x + y * 2) % INKS.length] : ["transparent", "var(--c-tone)"];
            const turn = variant === "loud" ? ((x * 3 + y) % 4) * 90 : ((x + y) % 2) * 180;
            return (
              <g key={`${x}-${y}`} transform={`translate(${x * cell} ${y * cell}) scale(${cell / 100})`}>
                {/* Overdraw by a hair so neighbouring tiles never show a seam. */}
                <rect width="100.6" height="100.6" fill={bg} />
                <path
                  d={MARKS[name]}
                  transform={`rotate(${turn} 50 50) translate(14 14) scale(.72)`}
                  fill="none"
                  stroke={fg}
                  strokeWidth={17}
                />
              </g>
            );
          })}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
