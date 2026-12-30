"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { Mark, MarkWall, paletteVars, type MarkName } from "./proof-marks";

/* ------------------------------------------------------------------ data */

type Section = {
  name: string;
  mark: MarkName;
  means: string;
  /** What a supervisor asks of this section. */
  ask: string;
  /** Specimen sentence: before, struck out, written in, after. */
  line: [before: string, struck: string, added: string, after: string];
  note: string;
};

const SECTIONS: Section[] = [
  {
    name: "Abstract",
    mark: "pilcrow",
    means: "New paragraph",
    ask: "Can a stranger tell what you found?",
    line: ["Repeated drought changed the soil community.", "This is very interesting.", "Fungi recovered first.", ""],
    note: "Say the finding.",
  },
  {
    name: "Introduction",
    mark: "caret",
    means: "Insert",
    ask: "Why does this need answering now?",
    line: ["Soils dry and rewet every season,", "", "yet recovery is rarely tracked,", "so we followed one plot."],
    note: "Show me the gap.",
  },
  {
    name: "Literature review",
    mark: "quote",
    means: "Add quotation marks",
    ask: "Which of these papers disagree?",
    line: ["Earlier work calls the community", "resilient", "“resilient”", "and never defines the term."],
    note: "Their word or yours?",
  },
  {
    name: "Methodology",
    mark: "transpose",
    means: "Swap the order",
    ask: "Could someone repeat this from the page?",
    line: ["Cores were", "sieved, then collected,", "collected, then sieved,", "before DNA was extracted."],
    note: "Check your steps.",
  },
  {
    name: "Results",
    mark: "space",
    means: "Add space",
    ask: "What does the figure show, unexplained?",
    line: ["Respiration fell in every dry cycle", "because microbes died", "(Figure 2)", "and rose on rewetting."],
    note: "Explain it later.",
  },
  {
    name: "Discussion",
    mark: "dele",
    means: "Delete",
    ask: "Which claim falls if I push it?",
    line: ["The pattern", "proves", "suggests", "that fungi buffer the community."],
    note: "Too strong.",
  },
  {
    name: "Conclusion",
    mark: "stet",
    means: "Let it stand",
    ask: "What should I still believe tomorrow?",
    line: ["Recovery is real", "", "but uneven", "on the plot we followed."],
    note: "Stet. Keep the hedge.",
  },
  {
    name: "References",
    mark: "query",
    means: "Query to author",
    ask: "Have you read it, or only cited it?",
    line: ["Every article is listed with", "a web link", "a DOI", "that resolves."],
    note: "Does this open?",
  },
];

const CITATION_STYLES = ["APA", "MLA", "Chicago", "Harvard", "IEEE", "Vancouver"];

const IN_THE_WORKS = [
  "Live drafting",
  "Comments in the margin",
  "AI edits you approve",
  "Every version kept",
  "The viva package",
];

/** Specimen log. The hashes are real SHA-256 prefixes over these rows, chained in order. */
const LOG = [
  { event: "Project created", detail: "Soil Microbiome Resilience", prev: "00000000", hash: "1de9de25" },
  { event: "Invite created", detail: "student@example.edu", prev: "1de9de25", hash: "35b470ed" },
  { event: "Member joined", detail: "Student", prev: "35b470ed", hash: "3624b4e4" },
  { event: "Project updated", detail: "Deadline 30 Jun", prev: "3624b4e4", hash: "90bf1f55" },
];
const TAMPERED = { row: 1, detail: "someone-else@example.edu", hash: "14c37286" };

/* ----------------------------------------------------------------- parts */

function Action({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      className={`inline-flex min-h-14 items-center justify-center bg-ink px-7 text-lg font-bold text-stock hover:bg-stock hover:text-ink ${className}`}
    >
      {children}
    </a>
  );
}

function Ribbon({ items, mark, className = "", back = false }: { items: string[]; mark: MarkName; className?: string; back?: boolean }) {
  const run = [...items, ...items, ...items, ...items];
  return (
    <div aria-hidden="true" className={`overflow-hidden whitespace-nowrap ${className}`}>
      <div className={`flex w-max ${back ? "su-run-back" : "su-run"}`}>
        {run.map((t, i) => (
          <span key={i} className="su-giant flex items-center text-[max(20px,calc(var(--u)*2))]">
            <span className="px-5 py-3">{t}</span>
            <Mark name={mark} className="size-7" width={18} />
          </span>
        ))}
      </div>
    </div>
  );
}

function ManuscriptPage({ section, index }: { section: Section; index: number }) {
  const [before, struck, added, after] = section.line;
  return (
    <figure className="su-stack relative mx-auto w-[84vw] max-w-[560px] rotate-[-3deg] lg:mb-[calc(var(--u)*-9.5)] lg:w-[calc(var(--u)*39)] lg:max-w-none">
      <div className="su-ear bg-stock flex flex-col px-6 pb-[25vw] pt-6 text-ink sm:pb-40 lg:min-h-[calc(var(--u)*35)] lg:px-[calc(var(--u)*2.6)] lg:pb-[calc(var(--u)*10)] lg:pt-[calc(var(--u)*2.2)]">
        <figcaption className="pr-10 text-sm font-bold">Specimen page {index + 1} of 8</figcaption>
        <h2 className="su-giant mt-auto pt-[17vw] text-[clamp(32px,calc(var(--u)*3.3),58px)] sm:pt-44 lg:pt-0">{section.name}</h2>
        <p className="mt-4 text-[18px] leading-[1.7] lg:text-[clamp(17px,calc(var(--u)*1.5),26px)]">
          {before}{" "}
          {struck && (
            <>
              <del className="decoration-ground decoration-[4px]">{struck}</del>{" "}
            </>
          )}
          <ins className="bg-a px-1.5 py-0.5 font-bold no-underline">{added}</ins> {after}
        </p>
        <p className="mt-4 self-start bg-ink px-3 py-1.5 text-base font-bold text-stock">{section.note}</p>
      </div>
      {/* The supervisor's mark breaks out of the page and crosses the headline. */}
      <div
        key={section.mark}
        className="su-pen pointer-events-none absolute right-[-4%] top-[-5%] w-[38%] lg:right-[-10%] lg:top-[-6%] lg:w-[33%]"
        aria-hidden="true"
      >
        <div className="su-sway">
          <div className="su-outlined text-a">
            <Mark name={section.mark} />
          </div>
        </div>
      </div>
    </figure>
  );
}

/* ------------------------------------------------------------------ page */

export default function SuperUI({
  startHref = "/projects/new",
  projectsHref = "/projects",
  initialSection = 0,
}: {
  startHref?: string;
  projectsHref?: string;
  initialSection?: number;
}) {
  const [open, setOpen] = useState(initialSection);
  const [still, setStill] = useState(false);
  const [tampered, setTampered] = useState(false);
  const section = SECTIONS[open];

  return (
    <div className="su relative overflow-x-clip" style={paletteVars(section.mark)} data-still={still} data-section={section.mark}>
      {/* ============================================================ hero */}
      <header className="relative isolate overflow-hidden pb-4">
        <div className="absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
          <div className="su-drift absolute left-0 top-0 h-[calc(100%+300px)] w-[calc(100%+300px)]">
            <MarkWall name={section.mark} cell={150} variant="tone" />
          </div>
        </div>

        <div className="relative z-40 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 lg:px-[calc(var(--u)*2)]">
          <a href="#top" className="su-giant flex min-h-11 items-center text-lg sm:text-2xl">
            ResearchMate
          </a>
          <nav aria-label="Main" className="flex items-center gap-2 text-base font-bold lg:gap-3">
            <HoldStill still={still} onChange={setStill} className="max-lg:hidden" />
            <a href={projectsHref} className="flex min-h-11 items-center bg-stock px-4 text-ink hover:bg-ink hover:text-stock">
              Your projects
            </a>
          </nav>
        </div>

        <h1 id="top" className="sr-only">
          Marked up. Stands up.
        </h1>

        <div className="relative isolate">
          <div aria-hidden="true" className="su-giant pointer-events-none relative z-0 text-center text-[21vw] lg:whitespace-nowrap lg:text-[calc(var(--u)*15)]">
            Marked <span className="max-lg:block max-lg:text-[30vw]">up</span>
          </div>

          <div className="absolute inset-x-[-4%] top-[56%] z-10 rotate-[-3deg] lg:top-[45%]">
            <Ribbon items={SECTIONS.map((s) => s.name)} mark={section.mark} className="bg-ink text-a" />
          </div>

          <div className="relative z-20 mt-[-5vw] grid gap-6 lg:mt-[calc(var(--u)*-2.6)] lg:grid-cols-[calc(var(--u)*25)_1fr_calc(var(--u)*25)] lg:items-start lg:px-[calc(var(--u)*2)]">
            <div className="order-2 mx-4 hidden bg-stock p-6 text-ink lg:order-1 lg:mx-0 lg:mt-[calc(var(--u)*3.6)] lg:block">
              <Pitch startHref={startHref} />
            </div>
            <div className="order-1 lg:order-2">
              <ManuscriptPage section={section} index={open} />
            </div>
            <div className="order-3 mx-4 hidden bg-a p-6 text-ink lg:mx-0 lg:mt-[calc(var(--u)*3.6)] lg:block">
              <MarkMeaning section={section} />
            </div>
          </div>

          <div
            aria-hidden="true"
            className="su-giant su-front pointer-events-none relative z-30 mt-[-20vw] text-center text-[20.6vw] lg:mt-[calc(var(--u)*1.8)] lg:whitespace-nowrap lg:text-[calc(var(--u)*15.4)]"
          >
            Stands <span className="max-lg:block max-lg:text-[30vw]">up</span>
          </div>
        </div>

        <div className="mt-5 grid sm:grid-cols-2 lg:hidden">
          <div className="bg-stock p-5 text-ink">
            <Pitch startHref={startHref} />
          </div>
          <div className="bg-a p-5 text-ink">
            <MarkMeaning section={section} />
          </div>
        </div>

        <fieldset className="mt-8 lg:mt-[calc(var(--u)*3.4)]">
          <legend className="mb-6 ml-4 bg-ink px-4 py-2 text-lg font-bold text-stock lg:ml-[calc(var(--u)*2)]">
            Open a section of the paper
          </legend>
          <HoldStill still={still} onChange={setStill} className="mb-8 ml-4 w-fit lg:hidden" />
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8">
            {SECTIONS.map((s, i) => (
              <label key={s.name} className="su-tab relative cursor-pointer" style={paletteVars(s.mark)}>
                <input
                  type="radio"
                  name="section"
                  value={s.name}
                  checked={i === open}
                  onChange={() => setOpen(i)}
                  className="absolute inset-0 z-10 cursor-pointer opacity-0"
                />
                <span className="block bg-ground">
                  <span className="block h-24 overflow-hidden lg:h-[calc(var(--u)*9)]">
                    <MarkWall name={s.mark} cell={48} />
                  </span>
                  <span
                    className={`flex min-h-14 items-center px-3 text-base font-bold leading-tight ${
                      i === open ? "bg-ink text-stock" : "bg-stock text-ink"
                    }`}
                  >
                    {s.name}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </header>

      <main id="main">
        {/* ========================================================= spines */}
        <section aria-labelledby="spines-heading" className="relative">
          <div className="relative isolate overflow-hidden bg-ink px-4 py-10 text-stock lg:px-[calc(var(--u)*2)] lg:pb-14 lg:pt-[calc(var(--u)*4)]">
            <h2 id="spines-heading" className="su-giant text-[14vw] lg:whitespace-nowrap lg:text-[calc(var(--u)*13.7)]">
              <span className="relative z-0 block">Eight hard</span>
              <span className="relative z-20 block text-a">questions</span>
            </h2>
            <div key={section.mark} className="su-pen absolute right-[4vw] top-[14vw] z-10 w-[30vw] text-ground lg:right-[calc(var(--u)*1)] lg:top-[calc(var(--u)*11.6)] lg:w-[calc(var(--u)*21)]" aria-hidden="true">
              <Mark name={section.mark} width={18} className="rotate-[4deg]" />
            </div>
            <p className="relative z-20 mt-8 max-w-[46ch] text-lg lg:mt-12 lg:text-xl">
              Every section has a job, and a supervisor who will ask about it. Pull one out to repaint the page in its inks.
            </p>
          </div>
          <ol>
            {SECTIONS.map((s, i) => (
              <Spine key={s.name} section={s} index={i} open={i === open} onOpen={() => setOpen(i)} />
            ))}
          </ol>
        </section>

        {/* ===================================================== two people */}
        <section aria-labelledby="pair-heading" className="relative isolate overflow-hidden">
          <h2 id="pair-heading" className="sr-only">
            Two people, one paper
          </h2>
          <div className="grid lg:grid-cols-2">
            <Side
              word="Professor"
              tone="a"
              items={[
                "Opens the project and names it.",
                "Sets the deadline and the citation style.",
                "Invites the student by email.",
                "Is the only one who can change the settings.",
              ]}
            />
            <Side
              word="Student"
              tone="b"
              items={[
                "Joins from a personal invite link.",
                "Sees the same project, deadline and people.",
                "Never sees another student’s project.",
                "Can’t change settings or delete anything.",
              ]}
            />
          </div>
          <div className="pointer-events-none relative z-10 mx-auto -mt-10 mb-12 w-[86vw] max-w-[620px] rotate-[-3deg] lg:absolute lg:left-1/2 lg:top-[calc(var(--u)*10.4)] lg:m-0 lg:w-[calc(var(--u)*25)] lg:-translate-x-1/2">
            <div className="su-stack [--stack-ink:var(--c-ink)]">
              <div className="su-ear bg-stock p-6 text-ink [--ear-ink:var(--c-ground)]">
                <Mark name="caret" className="size-16 text-ground" />
                <p className="su-giant mt-3 text-[34px] lg:text-[calc(var(--u)*3)]">One link. One student. Seven days.</p>
                <p className="mt-4 text-base">The invite works once, only for the address it was sent to, then it’s spent.</p>
              </div>
            </div>
          </div>
        </section>

        <Ribbon items={CITATION_STYLES} mark="quote" back className="bg-ground text-ink" />
        <p className="sr-only">Citation styles: {CITATION_STYLES.join(", ")}.</p>

        {/* ========================================================= record */}
        <section aria-labelledby="record-heading" className="relative isolate overflow-hidden bg-ink py-14 text-stock lg:py-20">
          <h2 id="record-heading" className="su-giant text-center text-[18vw] text-ground lg:whitespace-nowrap lg:text-[calc(var(--u)*10.6)]">
            On the record
          </h2>
          <div className="relative z-10 mx-4 mt-1 grid gap-8 lg:mx-[calc(var(--u)*8)] lg:-mt-[calc(var(--u)*1.6)] lg:grid-cols-[1.7fr_1fr]">
            <div className="su-stack [--stack-ink:var(--c-b)]">
              <div className="su-ear bg-stock p-5 text-ink lg:p-8">
                <h3 className="pr-8 text-xl font-bold">Specimen activity log</h3>
                <ol className="mt-4">
                  {LOG.map((row, i) => {
                    const bad = tampered && i === TAMPERED.row;
                    return (
                      <li key={row.hash} className={`grid gap-x-4 px-3 py-3 sm:grid-cols-[1fr_auto] ${bad ? "bg-a" : i % 2 ? "bg-stock" : "bg-ink/8"}`}>
                        <span>
                          <strong>{row.event}</strong>
                          <span className="block break-words">{bad ? TAMPERED.detail : row.detail}</span>
                        </span>
                        <span className="tabular-nums sm:text-right">
                          <span className="block">follows {row.prev}</span>
                          <span className="block font-bold">seal {row.hash}</span>
                        </span>
                        {bad && (
                          <span className="mt-2 font-bold sm:col-span-2">
                            Broken: this row now hashes to {TAMPERED.hash}, not {row.hash}.
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <p className="mt-4 text-lg font-bold" role="status">
                  {tampered ? "Check failed at entry 2. The edit shows." : "All 4 entries check out."}
                </p>
              </div>
            </div>
            <div className="self-center">
              <p className="text-xl leading-relaxed">
                Creating a project, sending an invite, joining and changing a setting are each written down once and sealed to the
                entry before. Change one afterwards and the seal no longer fits.
              </p>
              <label className="mt-6 inline-flex min-h-14 cursor-pointer items-center gap-3 bg-a px-5 text-lg font-bold text-ink">
                <input type="checkbox" className="size-6 accent-[var(--c-ink)]" checked={tampered} onChange={(e) => setTampered(e.target.checked)} />
                Tamper with entry 2
              </label>
            </div>
          </div>
        </section>

        {/* ========================================================= finale */}
        <section aria-labelledby="start-heading" className="relative isolate overflow-hidden">
          <div className="absolute inset-0 -z-10">
            <MarkWall name={section.mark} cell={110} />
          </div>
          <div className="pt-10 lg:pt-16">
            <h2 id="start-heading" className="su-giant su-front relative z-0 text-center text-[24vw] lg:whitespace-nowrap lg:text-[calc(var(--u)*17)]">
              Page <span className="max-lg:block">one</span>
            </h2>
            <div className="relative z-10 mx-auto mt-[1vw] w-[88vw] max-w-[1080px] pb-16 lg:-mt-[calc(var(--u)*2.8)]">
              <div className="su-ear grid gap-x-12 bg-stock p-6 text-ink lg:grid-cols-[1.2fr_1fr] lg:p-10">
                <div>
                <p className="max-w-[34ch] pr-6 text-2xl font-bold leading-snug">
                  Name the project, set a deadline, and send your student the link.
                </p>
                <Action href={startHref} className="mt-6 w-full sm:w-auto">
                  Start a project
                </Action>
                </div>
                <div>
                <h3 className="mt-9 text-lg font-bold lg:mt-0">Still being written</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {IN_THE_WORKS.map((t) => (
                    <li key={t} className="bg-ink/8 px-3 py-2 text-base">
                      {t}
                    </li>
                  ))}
                </ul>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function HoldStill({ still, onChange, className }: { still: boolean; onChange: (v: boolean) => void; className: string }) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-center gap-2 bg-stock px-3 text-base font-bold text-ink ${className}`}>
      <input type="checkbox" className="size-5 accent-[var(--c-ink)]" checked={still} onChange={(e) => onChange(e.target.checked)} />
      Hold still
    </label>
  );
}

function Pitch({ startHref }: { startHref: string }) {
  return (
    <div className="flex h-full flex-col gap-4">
      <p className="text-xl font-bold leading-snug max-lg:order-2">One research paper, one student, one supervisor with a pen.</p>
      <p className="text-base leading-relaxed max-lg:order-3">
        ResearchMate puts a professor and a student on the same project and keeps a record of what happened.
      </p>
      <Action href={startHref} className="w-full">
        Start a project
      </Action>
    </div>
  );
}

function MarkMeaning({ section }: { section: Section }) {
  return (
    <div className="flex items-start gap-4 lg:block">
      <Mark name={section.mark} className="size-16 shrink-0 lg:size-20" />
      <div>
        <p className="text-base font-bold lg:mt-3">{section.means}</p>
        <p className="su-giant mt-2 text-[26px] leading-none lg:text-[clamp(24px,calc(var(--u)*2.2),38px)]">{section.ask}</p>
      </div>
    </div>
  );
}

/** Eight bound theses on their sides. Shorter titles are set larger, so each spine is a different thickness. */
function Spine({ section, index, open, onOpen }: { section: Section; index: number; open: boolean; onOpen: () => void }) {
  const fit = Math.min(8.6, 61 / (section.name.length * 0.79));
  const fitSmall = Math.min(17, 90 / (section.name.length * 0.79));
  return (
    <li style={paletteVars(section.mark)}>
      <button
        type="button"
        onClick={onOpen}
        aria-pressed={open}
        className="su-spine relative grid w-full cursor-pointer overflow-hidden bg-ground text-left text-ink lg:grid-cols-[calc(var(--u)*66)_1fr]"
      >
        <span className="flex flex-col justify-center gap-2 px-4 py-5 lg:px-[calc(var(--u)*2)]">
          <span
            className="su-giant block text-[calc(var(--u)*var(--fit-s))] lg:text-[calc(var(--u)*var(--fit))]"
            style={{ "--fit": fit, "--fit-s": fitSmall } as CSSProperties}
          >
            {section.name}
          </span>
          <span className="flex items-baseline gap-x-4 text-lg font-bold leading-snug">
            <span className="tabular-nums">{index + 1}</span>
            <span>{section.ask}</span>
            {open && <span className="ml-auto shrink-0 bg-ink px-2 py-0.5 text-base text-stock">Open</span>}
          </span>
        </span>
        <span className="su-spine-art block h-20 overflow-hidden lg:h-full lg:w-[calc(100%+24px)]">
          <MarkWall name={section.mark} cell={64} />
        </span>
      </button>
    </li>
  );
}

function Side({ word, tone, items }: { word: string; tone: "a" | "b"; items: string[] }) {
  const right = tone === "b";
  return (
    <div className={`relative px-4 pb-16 pt-10 text-ink lg:min-h-[calc(var(--u)*38)] lg:px-[calc(var(--u)*2)] lg:pt-14 ${right ? "bg-b lg:text-right" : "bg-a"}`}>
      <h3 className="su-giant text-[13.4vw] lg:text-[calc(var(--u)*7)]">{word}</h3>
      <ul className={`mt-6 space-y-3 text-lg font-bold leading-snug lg:mt-10 lg:w-[calc(var(--u)*31)] lg:pr-4 lg:text-xl ${right ? "lg:ml-auto lg:pl-4 lg:pr-0" : ""}`}>
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}
