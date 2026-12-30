import { H, PIGMENTS, W, figure, type Dots } from "./figures";

/**
 * Dots rounded and ordered the way they are printed: by pigment and size, whole coordinates.
 * The cursor canvas uses the same version, so swapping it for the picture is invisible.
 */
export function asPrinted(dots: Dots): Dots {
  const radius = (i: number) => Math.round(dots.r[i] * 2) / 2;
  const groups = new Map<string, number[]>();
  for (let i = 0; i < dots.x.length; i++) {
    const key = `${dots.c[i]}:${radius(i)}`;
    const group = groups.get(key);
    if (group) group.push(i);
    else groups.set(key, [i]);
  }
  const order = [...groups.values()].flat();
  return {
    x: Float32Array.from(order, (i) => Math.round(dots.x[i])),
    y: Float32Array.from(order, (i) => Math.round(dots.y[i])),
    r: Float32Array.from(order, radius),
    c: Uint8Array.from(order, (i) => dots.c[i]),
  };
}

/**
 * Compact SVG paths: each dot is a zero-length line with a round cap, one path per pigment and
 * size, so hundreds of dots cost a few kilobytes and need no scripts.
 */
export function dotPaths(raw: Dots) {
  const dots = asPrinted(raw);
  const paths: { key: string; d: string; stroke: string; strokeWidth: number }[] = [];
  for (let i = 0; i < dots.x.length; i++) {
    const key = `${dots.c[i]}:${dots.r[i]}`;
    if (paths.at(-1)?.key !== key) paths.push({ key, d: "", stroke: PIGMENTS[dots.c[i]], strokeWidth: dots.r[i] * 2 });
    paths.at(-1)!.d += `M${dots.x[i]} ${dots.y[i]}h0`;
  }
  return paths;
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
