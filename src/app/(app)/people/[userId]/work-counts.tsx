import type { Work } from "@/lib/profile";
import { PIGMENTS } from "@/components/site/figures";

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const [MOST_DOTS, BOX] = [900, 260];

const KINDS = [
  { key: "edits", one: "edit to the text", many: "edits to the text", pigment: PIGMENTS[1] },
  { key: "comments", one: "comment or reply", many: "comments and replies", pigment: PIGMENTS[2] },
  { key: "sources", one: "source added", many: "sources added", pigment: PIGMENTS[3] },
  { key: "reviews", one: "source or suggestion reviewed", many: "sources and suggestions reviewed", pigment: PIGMENTS[4] },
] as const;

/** One dot for each piece of work, all at one scale, so the discs compare by area. */
export function WorkCounts({ work }: { work: Work }) {
  const kinds = KINDS.filter((kind) => work[kind.key] > 0);
  if (!kinds.length) return null;
  const most = Math.max(...kinds.map((kind) => work[kind.key]));
  const perDot = Math.ceil(most / MOST_DOTS);
  // Few dots are large, many are small, and the fullest disc always fits its box.
  const gap = Math.min(34, BOX / 2 / (Math.sqrt(most / perDot) + 0.75));

  return (
    <section aria-labelledby="work-heading" className="counts">
      <h2 id="work-heading" className="sr-only">
        All recorded work
      </h2>
      <ul style={{ "--kinds": kinds.length } as React.CSSProperties}>
        {kinds.map(({ key, one, many, pigment }) => {
          const n = work[key];
          const dots = Math.ceil(n / perDot);
          const half = Math.ceil(gap * (Math.sqrt(dots) + 0.75));
          const d = Array.from({ length: dots }, (_, i) => {
            const far = gap * Math.sqrt(i + (dots === 1 ? 0 : 0.5));
            return `M${(far * Math.cos(i * GOLDEN)).toFixed(1)} ${(far * Math.sin(i * GOLDEN)).toFixed(1)}h0`;
          }).join("");
          return (
            <li key={key}>
              <svg viewBox={`${-half} ${-half} ${2 * half} ${2 * half}`} style={{ width: `min(${2 * half}px, ${((2 * half) / (BOX + 40)) * 100}%)` }} aria-hidden="true" focusable="false">
                <path d={d} stroke={pigment} strokeWidth={(gap * 1.45).toFixed(1)} strokeLinecap="round" fill="none" />
              </svg>
              <p>
                <strong className="giant">{n.toLocaleString("en-GB")}</strong>
                {n === 1 ? one : many}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="counts-key">{perDot === 1 ? "One dot is one piece of work, from the first day until now." : `One dot is ${perDot} pieces of work, from the first day until now.`}</p>
    </section>
  );
}
