import { H, PIGMENTS, W, figure, type Dots } from "./figures";

/**
 * Dots as compact SVG paths: each dot is a zero-length line with a round cap, grouped by pigment
 * and size, so hundreds of dots cost a few kilobytes and need no scripts.
 */
export function dotPaths(dots: Dots) {
  const groups = new Map<string, string>();
  for (let i = 0; i < dots.x.length; i++) {
    const key = `${dots.c[i]}:${(Math.round(dots.r[i] * 2) / 2).toFixed(1)}`;
    groups.set(key, `${groups.get(key) ?? ""}M${Math.round(dots.x[i])} ${Math.round(dots.y[i])}h0`);
  }
  return [...groups].map(([key, d]) => {
    const [c, r] = key.split(":").map(Number);
    return { key, d, stroke: PIGMENTS[c], strokeWidth: r * 2 };
  });
}

/** Inline figure, for the static front page. */
export function DotFigure({ dots, className }: { dots: Dots; className?: string }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} aria-hidden="true" focusable="false">
      {dotPaths(dots).map(({ key, ...path }) => (
        <path key={key} {...path} strokeLinecap="round" fill="none" />
      ))}
    </svg>
  );
}

/** The two sizes the app prints: beside a title, and in a list. */
export const PRINT = { large: 2200, small: 460 } as const;

/** The same figure as a complete SVG file, served by /figure/[spec]. */
export function figureFile(kind: number, seed: number, size: keyof typeof PRINT) {
  const paths = dotPaths(figure(kind, PRINT[size], seed))
    .map((p) => `<path d="${p.d}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" fill="none" stroke-linecap="round">${paths}</svg>`;
}

/**
 * Figure on a dynamic page. It is an image, not inline SVG: pages stay small enough to stream in
 * one piece, and browsers cache each figure for good.
 */
export function FigureImage({ kind, seed = 1, size, className }: { kind: number; seed?: number; size: keyof typeof PRINT; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- next/image does not process SVG
  return <img src={`/figure/${kind}-${seed}-${size}.svg`} alt="" width={W} height={H} className={className} />;
}
