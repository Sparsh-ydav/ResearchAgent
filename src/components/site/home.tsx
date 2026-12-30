"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { DotFigure } from "./dot-figure";
import { createField, type FieldState } from "./dot-field";
import { FIGURE_COUNT, H, STUDIES, SWARMS, W, figure, network, overlap } from "./figures";

/* ------------------------------------------------------------------ data */

const WORDS = 5000;
const TRAVEL_MS = 1900;

type Label = [x: number, y: number, text: string];
type Section = { name: string; figure: string; ask: string; caption: string; labels: Label[]; lines?: ReactNode };

const { nodes, links } = network(1);

const SECTIONS: Section[] = [
  {
    name: "Abstract",
    figure: "Disc",
    ask: "Can a stranger tell what you found?",
    caption: "The whole paper at once. Most readers will see nothing else.",
    labels: [],
  },
  {
    name: "Introduction",
    figure: "Funnel",
    ask: "Why does this need answering now?",
    caption: "From what everyone knows down to the one thing nobody has asked.",
    labels: [
      [760, 250, "What is known"],
      [650, 500, "What is missing"],
      [610, 715, "Your question"],
    ],
  },
  {
    name: "Literature review",
    figure: "Citation network",
    ask: "Which of these papers disagree?",
    caption: "Each disc is a paper. Each line is one citing another. The colours are camps.",
    labels: [[520, 395, "Nobody works here yet"]],
    lines: links.map(([a, b], i) => (
      <line key={i} x1={nodes[a].x} y1={nodes[a].y} x2={nodes[b].x} y2={nodes[b].y} strokeWidth={1.2} opacity={0.45} />
    )),
  },
  {
    name: "Methodology",
    figure: "Sampling grid",
    ask: "Could someone repeat this from the page?",
    caption: "Everything you could have measured, with the plots you did measure lifted out.",
    labels: [],
  },
  {
    name: "Results",
    figure: "Swarm plot",
    ask: "What does the figure show, unexplained?",
    caption: "Five groups, one dot for each observation. No explanation yet.",
    labels: ["Control", "1", "2", "3", "4"].map((t, g) => [118 + g * 192, 742, t] as Label),
    lines: (
      <>
        <path d="M14 20V722H986" fill="none" strokeWidth={2} />
        {SWARMS.map((y, g) => (
          <path key={g} d={`M${40 + g * 192} ${y}h156`} strokeWidth={3} />
        ))}
      </>
    ),
  },
  {
    name: "Discussion",
    figure: "Contour map",
    ask: "Which claim falls if I push it?",
    caption: "The argument as terrain. High ground is well supported; the lowlands are guesses.",
    labels: [
      [345, 330, "What the data show"],
      [715, 458, "What you hoped"],
    ],
  },
  {
    name: "Conclusion",
    figure: "Forest plot",
    ask: "What should I still believe tomorrow?",
    caption: "Eight studies, the line of no effect, and the one estimate you will be asked to defend.",
    labels: [
      [560, 742, "No effect"],
      [740, 606, "Pooled estimate"],
    ],
    lines: (
      <>
        <path d="M500 12V750" strokeWidth={2} strokeDasharray="7 7" />
        {STUDIES.map((m, k) => (
          <path key={k} d={`M${500 + m * 480} ${34 + k * 55}v20`} strokeWidth={2} />
        ))}
      </>
    ),
  },
  {
    name: "References",
    figure: "Bibliography",
    ask: "Have you read it, or only cited it?",
    caption: "Every claim in the paper, owed to somebody. Colour marks the author.",
    labels: [],
  },
];

/** A real, public reference, set by hand in each style the project settings offer. */
const CITED: [style: string, before: string, year: string, after: string][] = [
  ["APA", "Turing, A. M. (", "1950", "). Computing machinery and intelligence. *Mind, LIX*(236), 433–460."],
  ["MLA", "Turing, A. M. “Computing Machinery and Intelligence.” *Mind*, vol. LIX, no. 236, ", "1950", ", pp. 433–60."],
  ["Chicago", "Turing, A. M. ", "1950", ". “Computing Machinery and Intelligence.” *Mind* LIX (236): 433–60."],
  ["Harvard", "Turing, A.M. (", "1950", ") ‘Computing machinery and intelligence’, *Mind*, LIX(236), pp. 433–460."],
  ["IEEE", "A. M. Turing, “Computing machinery and intelligence,” *Mind*, vol. LIX, no. 236, pp. 433–460, ", "1950", "."],
  ["Vancouver", "Turing AM. Computing machinery and intelligence. Mind. ", "1950", ";LIX(236):433-60."],
];

const italics = (text: string) => text.split("*").map((part, i) => (i % 2 ? <i key={i}>{part}</i> : part));

const RIGHTS: [task: string, professor: string, student: string][] = [
  ["Open a project", "Yes, and becomes its professor", "By invitation"],
  ["Set the title, deadline and citation style", "Yes", "No"],
  ["Invite a student", "Yes, by email", "No"],
  ["See the project and who is on it", "Yes", "Yes"],
  ["See another student’s project", "Only if they are on it", "No"],
  ["Delete a project or its history", "No", "No"],
];

/** Specimen log. Each hash is the real SHA-256 of the previous hash plus the row. */
const LOG = [
  { event: "Project created", detail: "Soil Microbiome Resilience", hash: "1de9de2569f2a6f48a7c7e10c91880e681040e51e57491bac9448c722c6616d1" },
  { event: "Invite created", detail: "student@example.edu", hash: "35b470ed2201ec1165913c627348d46727a0710030b8832f08ecee341516ba80" },
  { event: "Member joined", detail: "Student", hash: "3624b4e49b967bb9fe58f22a0a29685b6fb8758aeedafde0a51a2c653c4651b9" },
  { event: "Project updated", detail: "Deadline 30 Jun", hash: "90bf1f552124be2500b66dec893b2eb186c9b168e6fe1bfaa1888039324635ed" },
];
const FORGED = { row: 1, detail: "someone-else@example.edu", hash: "14c37286963b3b7eb8f79921ac66086e5cd8a5c18817a3ea8ff835f6c32e13b4" };

const IN_THE_WORKS = ["live drafting", "comments in the margin", "AI edits a professor must approve", "version history", "the viva package"];

/* ---------------------------------------------------------------- figure */

/** The living figure. Everything it draws is decoration for the text beside it, so it is hidden from readers. */
function LiveFigure({ open, still }: { open: number; still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const field = useRef<ReturnType<typeof createField>>(null);
  const state = useRef<FieldState>({ t: 1, time: 0, probe: [0, 0, 0] });
  const shown = useRef(FIGURE_COUNT - 1); // opens as a bibliography, then flies into the first figure
  const quiet = useRef(still);
  const wake = useRef<() => void>(() => {});
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    const cv = canvas.current!;
    field.current = createField(cv, frame.current!, WORDS, shown.current);
    if (!field.current) {
      setFlat(true);
      return;
    }
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let last = 0;
    let visible = true;
    let target = 0;
    const loop = (now: number) => {
      const s = state.current;
      const dt = Math.min(now - (last || now), 50);
      last = now;
      const calm = reduce.matches || quiet.current;
      s.t = reduce.matches ? 1 : Math.min(1, s.t + dt / TRAVEL_MS);
      if (!calm) s.time += dt / 1000;
      s.probe[2] += ((calm ? 0 : target) - s.probe[2]) * 0.14;
      field.current!.paint(s);
      raf = visible && (!calm || s.t < 1 || s.probe[2] > 0.01) ? requestAnimationFrame(loop) : 0;
    };
    wake.current = () => {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(loop);
      }
    };
    const stage = cv.parentElement!;
    const move = (e: PointerEvent) => {
      const box = cv.getBoundingClientRect();
      state.current.probe[0] = e.clientX - box.left;
      state.current.probe[1] = e.clientY - box.top;
      target = e.pointerType === "mouse" ? 1 : 0;
    };
    const leave = () => (target = 0);
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerleave", leave);
    const resize = new ResizeObserver(() => wake.current());
    resize.observe(cv);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) wake.current();
    });
    seen.observe(cv);
    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
      wake.current = () => {};
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerleave", leave);
      resize.disconnect();
      seen.disconnect();
    };
  }, []);

  useEffect(() => {
    if (shown.current !== open) {
      field.current?.go(shown.current, open);
      state.current.t = 0;
      shown.current = open;
    }
    quiet.current = still;
    wake.current();
  }, [open, still]);

  const section = SECTIONS[open];
  return (
    <>
      <canvas ref={canvas} className="pointer-events-none absolute inset-0 z-10 size-full" aria-hidden="true" />
      <div ref={frame} className="fig-box" aria-hidden="true">
        {flat && <DotFigure dots={figure(open, 1600)} className="absolute inset-0 size-full" />}
        <div key={open} className="fig-notes">
          {section.lines && (
            <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full stroke-ink">
              {section.lines}
            </svg>
          )}
          {section.labels.map(([x, y, text]) => (
            <span key={text} className={`fig-label ${y > 590 ? "max-lg:hidden" : ""}`} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}>
              {text}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

/** A hash drawn as 64 dots, one per hex digit, sized by its value. Different hash, different pattern. */
function Seal({ hash, className }: { hash: string; className?: string }) {
  return (
    <svg viewBox="0 0 640 44" className={className} aria-hidden="true">
      {[...hash].map((digit, i) => (
        <circle key={i} cx={(i % 32) * 20 + 10} cy={i < 32 ? 11 : 33} r={1.2 + parseInt(digit, 16) * 0.53} fill="currentColor" />
      ))}
    </svg>
  );
}

/** The two ways in. A visitor who opens the guest link gets a temporary account on the way. */
function WaysIn({ start, guest, className = "" }: { start: string; guest: string | null; className?: string }) {
  const size = "min-h-14 grow px-4 sm:grow-0 sm:px-7 sm:text-xl";
  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      <a href={start} className={`btn-primary ${size}`}>
        Start a project
      </a>
      {guest && (
        <a href={guest} className={`btn-outline ${size}`}>
          Use as guest
        </a>
      )}
    </div>
  );
}

const THUMBS = SECTIONS.map((_, kind) => figure(kind, 640));
const SHARED = overlap(1500);

/* ------------------------------------------------------------------ page */

export default function HomePage({
  startHref = "/projects/new",
  projectsHref = "/projects",
  allowGuests = true,
  initialSection = 2,
}: {
  startHref?: string;
  projectsHref?: string;
  /** Hides the guest button when sign-in is mandatory. */
  allowGuests?: boolean;
  initialSection?: number;
}) {
  const [open, setOpen] = useState(initialSection);
  const [still, setStill] = useState(false);
  const [forged, setForged] = useState(false);
  const section = SECTIONS[open];
  const guestHref = allowGuests ? projectsHref : null;

  return (
    <div className="site overflow-x-clip">
      <header className="masthead">
        <a href="#main" className="flex min-h-11 items-center font-display text-2xl font-bold tracking-[-0.02em]">
          ResearchMate
        </a>
        <nav aria-label="Main" className="flex items-center gap-x-6">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 max-sm:hidden">
            <input type="checkbox" className="size-5 accent-ink" checked={still} onChange={(e) => setStill(e.target.checked)} />
            Hold still
          </label>
          <a href={projectsHref} className="btn-secondary">
            Your projects
          </a>
        </nav>
      </header>

      <main id="main">
        {/* ------------------------------------------------ the figure */}
        <section className="stage" aria-labelledby="headline">
          <h1 id="headline" className="sr-only">
            Defend every word.
          </h1>
          <p className="giant giant-back" aria-hidden="true">
            Defend <span className="max-lg:block">every</span>
          </p>
          <LiveFigure open={open} still={still} />
          <p className="giant giant-front" aria-hidden="true">
            word.
          </p>

          <div className="stage-note">
            <p className="text-base font-bold">
              Figure {open + 1}. {section.name}
            </p>
            <p className="mt-2 font-display text-[clamp(28px,calc(var(--u)*2.5),44px)] leading-[1.04] tracking-[-0.02em]" aria-live="polite">
              {section.ask}
            </p>
            <WaysIn start={startHref} guest={guestHref} className="mt-5" />
            <p className="mt-5 text-base leading-normal">
              {section.caption} Each of the {WORDS.toLocaleString("en")} dots is one word of a paper.
            </p>
          </div>
        </section>

        <fieldset className="plates">
          <legend className="mb-4 text-lg font-bold">Open a section and its words rearrange</legend>
          <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-4 xl:grid-cols-8">
            {SECTIONS.map((s, i) => (
              <label key={s.name} className="plate">
                <input type="radio" name="section" value={s.name} checked={i === open} onChange={() => setOpen(i)} className="plate-radio" />
                <DotFigure dots={THUMBS[i]} className="w-full" />
                <span className="plate-name">{s.name}</span>
                <span className="block text-base">{s.figure}</span>
              </label>
            ))}
          </div>
          <label className="mt-8 flex min-h-11 w-fit cursor-pointer items-center gap-2 sm:hidden">
            <input type="checkbox" className="size-5 accent-ink" checked={still} onChange={(e) => setStill(e.target.checked)} />
            Hold still
          </label>
        </fieldset>

        {/* ---------------------------------------------------- table 1 */}
        <section className="pair" aria-labelledby="pair-heading">
          <DotFigure dots={SHARED} className="pair-discs" />
          <h2 id="pair-heading" className="giant pair-title">
            Two people, <span className="block">one paper</span>
          </h2>
          <div className="pair-table">
            <table>
              <caption>
                <strong>Table 1.</strong> Who can do what on a project. Roles belong to the project, so you can be a professor on
                one and a student on another.
              </caption>
              <thead>
                <tr>
                  <td />
                  <th scope="col">Professor</th>
                  <th scope="col">Student</th>
                </tr>
              </thead>
              <tbody>
                {RIGHTS.map(([task, professor, student]) => (
                  <tr key={task}>
                    <th scope="row">{task}</th>
                    <td data-role="Professor">{professor}</td>
                    <td data-role="Student">{student}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* -------------------------------------------------- citations */}
        <section className="cited" aria-labelledby="cited-heading">
          <h2 id="cited-heading" className="giant text-[13.5vw] lg:text-[calc(var(--u)*13.6)]">
            Watch the <span className="cited-year">year</span>
          </h2>
          <p className="mt-8 max-w-[52ch] text-xl lg:mt-12">
            One paper, six citation styles, and the date never sits still. Pick a style once, when you open the project.
          </p>
          <dl className="mt-10">
            {CITED.map(([style, before, year, after]) => (
              <div key={style} className="cited-row">
                <dt className="font-bold">{style}</dt>
                <dd className="font-display text-[clamp(21px,calc(var(--u)*2),36px)] leading-[1.22] tracking-[-0.01em]">
                  {italics(before)}
                  <span className="cited-year">{year}</span>
                  {italics(after)}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ----------------------------------------------------- record */}
        <section className="record" aria-labelledby="record-heading">
          <h2 id="record-heading" className="giant text-[14vw] lg:text-[calc(var(--u)*9.4)]">
            Nothing quietly <span className="lg:block">changes</span>
          </h2>
          <div className="record-note">
            <p className="text-xl leading-normal">
              Creating a project, inviting, joining and changing a setting are each logged once, with a fingerprint made from the
              entry and the one before it. Edit an entry later and its fingerprint no longer matches.
            </p>
            <label className="mt-6 inline-flex min-h-14 cursor-pointer items-center gap-3 bg-ground px-5 text-lg font-bold text-ink">
              <input type="checkbox" className="size-6 accent-ink" checked={forged} onChange={(e) => setForged(e.target.checked)} />
              Forge entry 2
            </label>
          </div>
          <ol className="record-log" aria-label="Specimen activity log">
            {LOG.map((row, i) => {
              const bad = forged && i === FORGED.row;
              return (
                <li key={row.hash} className="record-row">
                  <span>
                    <strong className="block text-xl">{row.event}</strong>
                    <span className="[overflow-wrap:anywhere]">{bad ? FORGED.detail : row.detail}</span>
                  </span>
                  <span className="min-w-0">
                    <Seal hash={row.hash} className="w-full text-ground" />
                    {bad && <Seal hash={FORGED.hash} className="seal-forged mt-2 w-full text-[#ff6a55]" />}
                  </span>
                  <span className="tabular-nums">
                    <span className="block">{row.hash.slice(0, 8)}</span>
                    {bad && <span className="mt-6 block font-bold text-[#ff6a55]">{FORGED.hash.slice(0, 8)}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="record-verdict font-display" role="status">
            {forged ? "Entry 2 does not match its fingerprint." : "All four entries match."}
          </p>
        </section>

        {/* ---------------------------------------------------- figure 9 */}
        <section className="last" aria-labelledby="last-heading">
          <svg viewBox="0 0 1400 620" className="last-axes" aria-hidden="true" preserveAspectRatio="none">
            <path d="M1 0V619H1400" fill="none" stroke="currentColor" strokeWidth={4} vectorEffect="non-scaling-stroke" />
            {Array.from({ length: 13 }, (_, i) => (
              <path key={i} d={`M${(i + 1) * 100} 619v-12M1 ${619 - (i + 1) * 100}h9`} stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <span className="last-dot" aria-hidden="true" />
          <h2 id="last-heading" className="giant text-[19vw] lg:text-[calc(var(--u)*14)]">
            Figure 9. <span className="block">Yours.</span>
          </h2>
          <div className="last-note">
            <p className="font-display text-3xl leading-tight">Name the project, set a deadline, send your student the link.</p>
            <WaysIn start={startHref} guest={guestHref} className="mt-6" />
            <p className="mt-6 text-base leading-normal">Still in draft: {IN_THE_WORKS.join(", ")}.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
