import { ACTIVITY_KINDS, activityChart, type ActivityKind } from "@/lib/activity";
import { formatDate } from "@/lib/format";

const COLOUR = Object.fromEntries(ACTIVITY_KINDS.map((k) => [k.kind, k.colour])) as Record<ActivityKind, string>;
const STEP = 10;
const ROWS = 20;
const HEIGHT = ROWS * STEP + 4;

/** Work per day as stacks of dots, today at the right. The same numbers follow as a table. */
export function ActivityChart({ entries }: { entries: { created_at: string; event_type: string }[] }) {
  const { days, per } = activityChart(entries);
  const total = days.reduce((sum, d) => sum + d.total, 0);
  const active = days.filter((d) => d.total);
  if (!total) return <p>Nothing was recorded in the last 13 weeks.</p>;
  const tallest = Math.max(...days.map((d) => d.dots.length));
  const top = HEIGHT - Math.max(tallest, 4) * STEP - 4;

  return (
    <figure className="activity-chart">
      <figcaption>
        {total.toLocaleString("en-GB")} {total === 1 ? "entry" : "entries"} on {active.length} {active.length === 1 ? "day" : "days"} in the last 13 weeks. {per === 1 ? "One dot is one entry." : `One dot is up to ${per} entries.`}
      </figcaption>
      <svg viewBox={`0 ${top} ${days.length * STEP} ${HEIGHT - top}`} role="img" aria-label="Entries per day. The table below has the numbers.">
        {days.map((d, i) => (
          <g key={d.day}>
            <rect x={i * STEP} y={top} width={STEP} height={HEIGHT - top} fill="transparent">
              <title>{`${formatDate(d.day)}: ${d.total} ${d.total === 1 ? "entry" : "entries"}`}</title>
            </rect>
            {d.dots.map((kind, n) => (
              <circle key={n} cx={i * STEP + STEP / 2} cy={HEIGHT - 7 - n * STEP} r={4.1} fill={COLOUR[kind]} className="pointer-events-none" />
            ))}
          </g>
        ))}
        <line x1="0" x2={days.length * STEP} y1={HEIGHT - 1} y2={HEIGHT - 1} stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <p className="activity-axis" aria-hidden="true">
        <span>{formatDate(days[0].day)}</span>
        <span>{formatDate(days[Math.floor(days.length / 2)].day)}</span>
        <span>Today</span>
      </p>
      <details className="mt-2">
        <summary className="btn-secondary list-item!">Show as a table</summary>
        <table className="mt-2 border-y-[3px] border-ink text-left text-base">
          <thead className="border-b-2 border-ink">
            <tr>
              <th scope="col" className="py-2 pr-10">Day</th>
              <th scope="col" className="py-2">Entries</th>
            </tr>
          </thead>
          <tbody>
            {[...active].reverse().map((d) => (
              <tr key={d.day}>
                <td className="py-1.5 pr-10">{formatDate(d.day)}</td>
                <td className="py-1.5 tabular-nums">{d.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
