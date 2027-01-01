import { formatDate } from "@/lib/format";
import { count, dotScale, legendSteps, WEEKS, type Year, type YearDay } from "@/lib/profile";

/** One week is 20 units wide and one weekday 26 high. */
const [COL, ROW, LARGEST] = [20, 26, 14];
/** The year is printed as two halves: side by side, or one above the other on a phone. */
const HALVES = [
  { from: 0, weeks: 27 },
  { from: 27, weeks: WEEKS - 27 },
];
const pieces = (n: number) => count(n, "piece of work", "pieces of work");
const monthOf = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
const longDate = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export function YearFigure({ year, isYou, name }: { year: Year; isYou: boolean; name: string }) {
  const scale = dotScale(year.busiest?.n ?? 0);
  const radius = (n: number) => Math.max(3, LARGEST * Math.sqrt(n / scale));
  const today = year.days.at(-1)!;
  const marked = year.busiest ?? today;
  const note = !year.busiest
    ? `Today, ${longDate(today.day)}`
    : year.active.length === 1
      ? `${longDate(marked.day)}: ${pieces(marked.n)}`
      : `Busiest day, ${longDate(marked.day).replace(/^\w+ /, "")}: ${pieces(marked.n)}`;

  return (
    <section aria-labelledby="year-heading" className="year">
      <div className="year-head">
        <h2 id="year-heading" className="giant year-title">
          The last year
        </h2>
        <div className="year-says">
          <p>
            {year.busiest ? (
              <>
                <strong>
                  {pieces(year.total)} on {count(year.active.length, "day")}
                </strong>{" "}
                since {formatDate(year.days[0].day)}. Every edit, comment, source, review or other recorded action counts as one.
              </>
            ) : isYou ? (
              <>
                <strong>Nothing recorded yet.</strong> Each small dot is a day. The first large one appears on the day you write, comment or add a source.
              </>
            ) : (
              <>
                <strong>Nothing recorded yet.</strong> Each small dot is a day. {name}&rsquo;s first piece of work in a project you share will show here.
              </>
            )}
          </p>
          {!isYou && <p>Only projects you share with {name} are counted.</p>}
        </div>
      </div>

      <div className="year-plot" aria-hidden="true">
        {HALVES.map((half) => (
          <Half key={half.from} {...half} year={year} radius={radius} marked={marked} note={note} />
        ))}
      </div>

      {year.busiest && (
        <div className="year-foot">
          <ul className="year-legend" aria-label="Dot sizes">
            <li>
              <Sample r={1.7} quiet /> No work
            </li>
            {legendSteps(scale).map((n) => (
              <li key={n}>
                <Sample r={radius(n)} /> {n.toLocaleString("en-GB")}
              </li>
            ))}
            <li>pieces of work in one day</li>
          </ul>
          <details className="year-table">
            <summary>Show as a table</summary>
            <table>
              <caption className="sr-only">Recorded work by month</caption>
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col">Days with work</th>
                  <th scope="col">Pieces of work</th>
                </tr>
              </thead>
              <tbody>
                {byMonth(year.active).map(([month, days, n]) => (
                  <tr key={month}>
                    <th scope="row">{month}</th>
                    <td>{days}</td>
                    <td>{n.toLocaleString("en-GB")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}
    </section>
  );
}

function Half({ from, weeks, year, radius, marked, note }: { from: number; weeks: number; year: Year; radius: (n: number) => number; marked: YearDay; note: string }) {
  const inside = (week: number) => week >= from && week < from + weeks;
  const x = (week: number) => (week - from + 0.5) * COL;
  const y = (weekday: number) => (weekday + 0.5) * ROW;
  const days = year.days.filter((d) => inside(d.week));
  const months = year.months.filter((m) => inside(m.week));
  const at = ((marked.week - from + 0.5) / weeks) * 100;

  return (
    <div className="year-half">
      <div className="year-months">
        {/* Halves stand alone on a phone, so the second one also names the month it starts in. */}
        {from > 0 && months[0]?.week - from > 2 && <span className="year-month-start">{monthOf(days[0].day)}</span>}
        {months.map((m) => (
          <span key={m.week} className={m.week - from < weeks - 2 ? undefined : "year-month-last"} style={m.week - from < weeks - 2 ? { left: `${((m.week - from) / weeks) * 100}%` } : { right: 0 }}>
            {m.label}
          </span>
        ))}
      </div>
      <div className="year-dots">
        {["Mon", "Wed", "Fri"].map((label, i) => (
          <span key={label} style={{ top: `${((i * 2 + 0.5) / 7) * 100}%` }}>
            {label}
          </span>
        ))}
        <svg viewBox={`0 0 ${weeks * COL} ${7 * ROW}`}>
          <path className="year-quiet" d={days.filter((d) => !d.n).map((d) => `M${x(d.week)} ${y(d.weekday)}h0`).join("")} />
          {inside(marked.week) && <path className="year-pointer" d={`M${x(marked.week)} ${y(marked.weekday)}V${7 * ROW}`} />}
          {inside(marked.week) && !marked.n && <circle className="year-today" cx={x(marked.week)} cy={y(marked.weekday)} r="7" />}
          {days
            .filter((d) => d.n)
            .sort((a, b) => b.n - a.n) // a small dot is never hidden behind a large neighbour
            .map((d) => (
              <g key={d.day} className="year-day">
                <title>{`${longDate(d.day)}: ${pieces(d.n)}`}</title>
                <rect x={x(d.week) - COL / 2} y={y(d.weekday) - ROW / 2} width={COL} height={ROW} />
                <circle cx={x(d.week)} cy={y(d.weekday)} r={radius(d.n).toFixed(1)} />
              </g>
            ))}
        </svg>
      </div>
      {inside(marked.week) && (
        <p className="year-note" style={at > 50 ? { margin: `0 calc(${100 - at}% - 1px) 0 auto`, borderRightWidth: 2, paddingRight: 8, textAlign: "right" } : { marginLeft: `calc(${at}% - 1px)`, borderLeftWidth: 2, paddingLeft: 8 }}>
          {note}
        </p>
      )}
    </div>
  );
}

/** Drawn at the size the plot has on a wide screen. */
function Sample({ r, quiet }: { r: number; quiet?: boolean }) {
  return (
    <svg viewBox="-15 -15 30 30" width="36" height="36" aria-hidden="true" focusable="false">
      <circle r={r.toFixed(1)} className={quiet ? "year-sample-quiet" : "year-sample"} />
    </svg>
  );
}

function byMonth(active: YearDay[]): [month: string, days: number, n: number][] {
  const months = new Map<string, [number, number]>();
  for (const { day, n } of active) {
    const month = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
    const [days, sum] = months.get(month) ?? [0, 0];
    months.set(month, [days + 1, sum + n]);
  }
  return [...months].map(([month, [days, n]]) => [month, days, n]);
}
