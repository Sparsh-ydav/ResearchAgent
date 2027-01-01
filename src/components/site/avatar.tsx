import { PIGMENTS, random } from "./figures";

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const TURN = 2 * Math.PI;

/** How a disc is divided between its two pigments: true means the second one. `t` is 0 in the middle, 1 at the edge. */
type Split = (t: number, angle: number) => boolean;

function split(rnd: () => number): Split {
  const kind = Math.floor(rnd() * 7);
  const tilt = rnd() * TURN;
  const amount = rnd();
  const across = (t: number, angle: number) => t * Math.cos(angle - tilt);
  const wedge = (angle: number, arms: number) => (((((angle - tilt) / TURN) * arms) % 1) + 1) % 1;
  return (
    [
      (t) => t < 0.42 + amount * 0.24, // a core
      (t) => t > 0.36 && t < 0.72, // a ring
      (t, angle) => across(t, angle) > amount * 0.2, // two halves
      (t, angle) => Math.hypot(t * Math.cos(angle) - 0.42 * Math.cos(tilt), t * Math.sin(angle) - 0.42 * Math.sin(tilt)) < 0.62, // an eclipse
      (_t, angle) => wedge(angle, 2 + Math.floor(amount * 2)) < 0.5, // quarters or sixths
      (t, angle) => wedge(angle + t * 2.6, 1 + Math.floor(amount * 3)) < 0.5, // a spiral
      (t, angle) => Math.abs(across(t, angle)) < 0.3, // a band
    ] satisfies Split[]
  )[kind];
}

/** Small discs have fewer, larger dots, so the same division still shows. */
const dotCount = (size: number) => (size < 34 ? 34 : size < 64 ? 52 : size < 140 ? 120 : size < 400 ? 260 : 900);

/**
 * Someone's own disc of dots, drawn from their id: the same person always looks the same, and
 * nobody has to upload a picture. Decorative, so always print the name beside it.
 */
export function Avatar({ id, size = 40, className = "" }: { id: string; size?: number; className?: string }) {
  let seed = 0x811c9dc5;
  for (const ch of id) seed = Math.imul(seed ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  const rnd = random(seed);
  const main = Math.floor(rnd() * 5);
  const second = (main + 1 + Math.floor(rnd() * 4)) % 5;
  const inSecond = split(rnd);
  const count = dotCount(size);
  const gap = 47 / Math.sqrt(count);
  const width = (gap * (count < 100 ? 1.62 : 1.42)).toFixed(1);

  // One path per pigment: each dot is a line of no length with round ends.
  const paths = ["", ""];
  for (let i = 0; i < count; i++) {
    const far = Math.sqrt(i + 0.5);
    const angle = i * GOLDEN;
    paths[inSecond(far / Math.sqrt(count), angle) ? 1 : 0] += `M${(far * gap * Math.cos(angle)).toFixed(1)} ${(far * gap * Math.sin(angle)).toFixed(1)}h0`;
  }

  return (
    <svg viewBox="-50 -50 100 100" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">
      {paths.map((d, i) => (
        <path key={i} d={d} stroke={PIGMENTS[i ? second : main]} strokeWidth={width} strokeLinecap="round" fill="none" />
      ))}
    </svg>
  );
}
