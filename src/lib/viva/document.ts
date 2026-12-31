import type { SourceStatus } from "@/lib/database.types";
import { REFERENCE_TITLES, formatReferences, isNumbered } from "@/lib/citations";
import { formatDate, formatDateTime } from "@/lib/format";
import { STATUS_LABELS, wordLabel } from "@/lib/sections";
import { SOURCE_STATUS_LABELS, safeHref } from "@/lib/sources";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { chainDetail, chainHeadline, textHeadline } from "./names";
import { readPaper, type Block } from "./paper";
import { KIND_LABELS, changes, lookups, sentence, versionReason, type Lookups } from "./text";
import { ASIDE, BLUE, BODY, INK, MAIN, MAIN_WIDTH, OCHRE, PAGE, RED, SMALL, TEAL, Typesetter, WIDTH, type Line, type Run, type Text } from "./typeset";
import type { Version, VivaData } from "./types";

const SOURCE_DOTS: Record<SourceStatus, string> = { approved: TEAL, questioned: RED, pending: OCHRE };
const PAPER_SIZE = 11;
const PAPER_LEADING = 16.5;
const MAX_CHANGES = 12;

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const longDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

type Context = { t: Typesetter; data: VivaData; names: Lookups };

// ---- shared pieces

/** A numbered part: starts a page, with the heaviest rule and the largest title. */
function part({ t }: Context, title: string, id: string, intro?: Text): PDFKit.PDFOutline {
  t.setPart(title);
  t.newPage();
  t.destination(id);
  const bookmark = t.bookmark(title);
  t.rule(4);
  t.space(12);
  t.text({ text: title, bold: true }, { x: 0, width: WIDTH, size: 34, leading: 37, tracking: -0.9 });
  t.space(12);
  if (intro) {
    t.text(intro);
    t.space(14);
  }
  return bookmark;
}

function heading({ t }: Context, title: string, { id, number, under, size = 17 }: { id?: string; number?: string; under?: PDFKit.PDFOutline; size?: number } = {}) {
  const lines = t.lines({ text: title, bold: true }, { size, tracking: -0.2 });
  t.space(18);
  t.need(Math.min(lines.length, 6) * size * 1.2 + 70);
  if (id) t.destination(id);
  if (under) t.bookmark(title, under);
  t.rule(1.5);
  t.space(7);
  t.row([{ x: 0, lines: t.lines(number ?? "", { size: SMALL, width: ASIDE }) }, { x: MAIN, lines }], { size, leading: size * 1.2 });
  t.space(6);
}

// ---- the paper

const statusCounts = (data: VivaData) => {
  const left = data.sources.filter((s) => s.status !== "approved" || s.withdrawn_at);
  const parts = (["questioned", "pending"] as const)
    .map((status) => ({ n: left.filter((s) => s.status === status && !s.withdrawn_at).length, label: status === "pending" ? "waiting for review" : "questioned" }))
    .concat({ n: left.filter((s) => s.withdrawn_at).length, label: "withdrawn" })
    .filter(({ n }) => n)
    .map(({ n, label }) => `${n} ${label}`);
  return { left: left.length, detail: parts.join(", ") };
};

/** Which sources are listed and what an entry can't say, for the reader to know. */
export function referenceNote(data: VivaData): string {
  const { left, detail } = statusCounts(data);
  return [
    `Set in ${CITATION_STYLE_LABELS[data.project.citation_style]} from the project’s sources. Only approved sources are listed.`,
    left ? `${count(left, "source")} ${left === 1 ? "was" : "were"} left out: ${detail}.` : data.sources.length ? "None were left out." : "",
    "Journal, publisher, pages and access dates aren’t recorded, so entries leave them out.",
    isNumbered(data.project.citation_style) ? "Entries are numbered in the order the sources were added." : "",
    "Citations in the text are as the student typed them.",
  ]
    .filter(Boolean)
    .join(" ");
}

function references({ t, data }: Context) {
  const style = data.project.citation_style;
  const list = formatReferences(data.sources.filter((s) => s.status === "approved" && !s.withdrawn_at), style);
  const numbered = isNumbered(style);
  if (!list.length) t.text({ text: "No approved sources.", italic: true }, { size: PAPER_SIZE });
  for (const { label, segments } of list) {
    // Author-date styles hang every line but the first.
    const lines = t.lines(segments, { size: PAPER_SIZE, width: numbered ? MAIN_WIDTH - 26 : MAIN_WIDTH - 18 });
    if (numbered) {
      t.row([{ x: MAIN, lines: t.lines(label, { size: PAPER_SIZE, width: 26 }) }, { x: MAIN + 26, lines }], { size: PAPER_SIZE, leading: 15.5 });
    } else {
      lines.forEach((line, i) => (line.indent = i ? 18 : 0));
      t.row([{ x: MAIN, lines }], { size: PAPER_SIZE, leading: 15.5 });
    }
    t.space(5);
  }
  t.space(5);
  t.text(referenceNote(data), { size: SMALL });
}

function paperBlocks({ t }: Context, blocks: Block[]) {
  blocks.forEach((block, i) => {
    const size = block.heading ? (block.heading === 2 ? 14 : 12) : PAPER_SIZE;
    const leading = block.heading ? size * 1.25 : PAPER_LEADING;
    const runs: Run[] = block.heading ? block.runs.map((run) => ({ ...run, bold: true })) : block.runs;
    const inList = Boolean(block.indent);
    if (block.heading) {
      if (i) t.space(8);
      t.need(leading + 2 * PAPER_LEADING + 6);
    }
    t.text(runs, { size, leading, indent: block.indent * 20, marker: block.marker, bars: block.quotes.map((level) => level * 20 - 12) });
    const next = blocks[i + 1];
    const gap = block.heading || (inList && next?.indent) ? 4 : 9; // items of a list stay close together
    for (const level of block.quotes) {
      if (next?.quotes.includes(level)) t.doc.rect(PAGE.left + MAIN + level * 20 - 12, t.y, 1.5, gap).fill(INK);
    }
    t.space(gap);
  });
}

const isReferenceSection = (title: string) => /^(?:references?(?: list)?|bibliography|works cited|literature cited)$/i.test(title.trim());

/** Every section as it stands, then the reference list: in the paper's own References section if it has one. */
function paper(context: Context, under?: PDFKit.PDFOutline) {
  const { t, data } = context;
  const home = data.sections.findLast((s) => isReferenceSection(s.title));
  data.sections.forEach((section, i) => {
    heading(context, section.title, { id: `paper-${section.id}`, number: String(i + 1), under, size: 20 });
    const blocks = readPaper(section.content);
    paperBlocks(context, blocks);
    if (section === home) {
      t.destination("references");
      references(context);
    } else if (!blocks.length) t.text({ text: "This section has no text yet.", italic: true }, { size: PAPER_SIZE });
  });
  if (!home) {
    heading(context, REFERENCE_TITLES[data.project.citation_style], { id: "references", under, size: 20 });
    references(context);
  }
}

// ---- the package's other parts

function peopleLines(data: VivaData, role: "professor" | "student"): Text {
  const people = data.people.filter((p) => p.role === role);
  if (!people.length) return role === "student" ? "No student has joined" : "None";
  return people.flatMap((p, i): Run[] => [
    { text: `${i ? "\n" : ""}${p.name || "Guest"}`, bold: true },
    ...(p.email ? [{ text: `  ${p.email}` }] : []),
  ]);
}

function cover({ t, data, names }: Context) {
  const { project, chain } = data;
  const long = project.title.length;
  const size = long <= 30 ? 58 : long <= 70 ? 44 : long <= 120 ? 34 : 27;
  t.rule(6);
  t.space(10);
  t.text({ text: "Viva package", bold: true }, { x: 0, width: WIDTH, size: 13 });
  t.space(26);
  t.text({ text: project.title, bold: true }, { x: 0, width: WIDTH, size, leading: size * 0.98, tracking: -size * 0.03 });
  t.space(34);
  t.rule(1.5);
  t.space(8);

  const students = data.people.filter((p) => p.role === "student").length;
  const professors = data.people.filter((p) => p.role === "professor").length;
  const rows: [string, Text][] = [
    [students > 1 ? "Students" : "Student", peopleLines(data, "student")],
    [professors > 1 ? "Professors" : "Professor", peopleLines(data, "professor")],
    ["Started", formatDate(project.created_at)],
    ["Deadline", project.deadline ? formatDate(project.deadline) : "None set"],
    ["Citation style", CITATION_STYLE_LABELS[project.citation_style]],
    ["Generated", `${formatDateTime(data.generated_at)} by ${names.person(data.generated_by)}`],
  ];
  for (const [label, value] of rows) {
    t.entry(label, value, { size: 11, leading: 16 });
    t.space(5);
  }

  t.space(16);
  t.need(230);
  t.rule(4);
  t.space(12);
  t.entry("Record", [{ text: "", dot: chain.problems.length ? RED : TEAL }, { text: ` ${chainHeadline(chain)}`, bold: true }], { size: 18, leading: 23 });
  t.space(3);
  t.text(chainDetail(chain), { size: 11, leading: 16 });
  const wrong = data.text_problems ?? [];
  t.space(8);
  t.entry("Text", [{ text: "", dot: wrong.length ? RED : TEAL }, { text: ` ${textHeadline(wrong)}`, bold: true }], { size: 18, leading: 23 });
  t.space(3);
  t.text(
    wrong.length
      ? `Rebuilding these from the edits gives something else, so they were not written in the editor: ${wrong.slice(0, 12).join("; ")}${wrong.length > 12 ? `; and ${wrong.length - 12} more, listed in data/chain.json` : ""}.`
      : "Every section and every saved version was rebuilt from its edits, one by one, and compared.",
    { size: 11, leading: 16 },
  );
  if (chain.problems.length) t.text([{ text: "See which entries", goTo: "timeline" }, " at the start of the timeline."], { size: 11, leading: 16 });
  t.space(12);
  // One unbroken line, so it can be copied and compared.
  t.entry("Latest hash", [{ text: chain.latest_hash ?? "None", bold: true }], { size: 10 });
  t.space(5);
  t.text(
    "Every entry in the activity log carries a hash of its own contents and of the entry before it. Changing an old entry would change every hash after it, including this one. README.txt in the ZIP explains how to check this without ResearchMate.",
    { size: SMALL },
  );
  if (t.lacks(JSON.stringify(data))) {
    t.space(10);
    t.text("This project contains characters that this document’s typeface doesn’t have, such as Chinese or emoji. They are shown as [?], or as [? ×12] for twelve in a row. The complete text is in the data folder of the ZIP.", { size: SMALL });
  }
}

type ContentsEntry = { title: string; id: string; items?: { title: string; id: string }[] };

function contents(context: Context, entries: ContentsEntry[]) {
  const { t } = context;
  t.setPart("Contents");
  t.newPage();
  t.bookmark("Contents");
  t.rule(4);
  t.space(12);
  t.text({ text: "Contents", bold: true }, { x: 0, width: WIDTH, size: 34, leading: 37, tracking: -0.9 });
  t.space(12);
  const width = MAIN_WIDTH - 40; // room for the page number
  for (const { title, id, items } of entries) {
    t.need(50);
    t.rule(1.5);
    t.space(6);
    t.numberLater(id, t.text({ text: title, bold: true, goTo: id }, { size: 13, width }));
    for (const item of items ?? []) t.numberLater(item.id, t.text({ text: item.title, goTo: item.id }, { size: BODY, width }));
    t.space(9);
  }
}

function sources(context: Context) {
  const { t, data, names } = context;
  const counts = (["approved", "questioned", "pending"] as const).map((s) => `${data.sources.filter((x) => x.status === s).length} ${SOURCE_STATUS_LABELS[s].toLowerCase()}`);
  part(context, "Sources", "sources", data.sources.length ? `${count(data.sources.length, "source")}: ${counts.join(", ")}. In the order they were added.` : "No sources were added.");
  if (!data.sources.length) return;

  const columns = { number: 0, source: 26, review: 312 };
  const sourceWidth = columns.review - columns.source - 20;
  const reviewWidth = WIDTH - columns.review;
  const head = () => {
    t.rule(3);
    t.space(4);
    const cell = (text: string, width: number) => t.lines({ text, bold: true }, { size: SMALL, width });
    // After a page break the head sits at the top, where space() adds nothing.
    t.row([
      { x: columns.number, lines: cell("No.", 26) },
      { x: columns.source, lines: cell("Source", sourceWidth) },
      { x: columns.review, lines: cell("Review", reviewWidth) },
    ], { size: SMALL });
    t.space(3);
    t.rule(1);
    t.space(5);
  };
  head();
  data.sources.forEach((s, i) => {
    const size = 10;
    const kind = { pdf: "PDF file", doi: "DOI", url: "Web address" }[s.kind] ?? s.kind;
    const source: Text = [{ text: s.title, bold: true }];
    if (s.authors || s.year) source.push(`\n${[s.authors, s.year].filter(Boolean).join(", ")}`);
    if (s.link) source.push("\n", { text: s.link, link: safeHref(s.link) ?? undefined });
    source.push(`\n${kind}, added by ${names.person(s.uploaded_by)} on ${formatDate(s.created_at)}`);
    const review: Text = [{ text: "", dot: SOURCE_DOTS[s.status] }, { text: ` ${SOURCE_STATUS_LABELS[s.status]}`, bold: true }];
    if (s.withdrawn_at) review.push(`\nWithdrawn by ${names.person(s.withdrawn_by)}, ${formatDate(s.withdrawn_at)}`);
    if (s.reviewed_at) review.push(`\n${names.person(s.reviewed_by)}, ${formatDate(s.reviewed_at)}`);
    if (s.review_note) review.push(`\n${s.review_note}`);
    if (i) {
      t.space(6);
      if (t.need(34)) head();
      else {
        t.rule(0.5);
        t.space(6);
      }
    }
    t.row(
      [
        { x: columns.number, lines: t.lines(String(i + 1), { size, width: 26 }) },
        { x: columns.source, lines: t.lines(source, { size, width: sourceWidth }) },
        { x: columns.review, lines: t.lines(review, { size, width: reviewWidth }) },
      ],
      { size, repeat: head },
    );
  });
  t.space(6);
  t.rule(3);
}

/** Bars for the words in each version. The numbers are printed too, on the bars or in the list below. */
function wordChart({ t }: Context, versions: Version[]) {
  const height = 78;
  t.need(height + 60);
  t.space(16);
  const top = t.y;
  const max = Math.max(...versions.map((v) => v.word_count), 1);
  const step = Math.min(MAIN_WIDTH / versions.length, 44);
  const bar = Math.max(step * 0.7, Math.min(step, 0.6));
  const label = (text: string, x: number, y: number, width: number) => {
    const y0 = t.y;
    t.y = y;
    t.row([{ x, lines: t.lines(text, { size: 8, width }) }], { size: 8, leading: 11 });
    t.y = y0;
  };
  versions.forEach((v, i) => {
    const h = (v.word_count / max) * height;
    if (h) t.doc.rect(PAGE.left + MAIN + i * step, top + height - h, bar, h).fill(BLUE);
    if (step >= 27) {
      label(v.word_count.toLocaleString("en-GB"), MAIN + i * step, top + height - h - 12, step);
      label(String(v.number), MAIN + i * step, top + height + 4, step);
    }
  });
  t.doc.rect(PAGE.left + MAIN, top + height, MAIN_WIDTH, 1.5).fill(INK);
  label("Words in each version", 0, top + height - 11, ASIDE);
  label("Version", 0, top + height + 4, ASIDE);
  if (step < 27) {
    label(`Highest: ${wordLabel(Math.max(...versions.map((v) => v.word_count)))}`, MAIN, top - 14, MAIN_WIDTH);
    label(`${versions[0].number} to ${versions.at(-1)!.number}`, MAIN, top + height + 4, MAIN_WIDTH);
  }
  t.y = top + height + 24;
}

function changeLines({ t }: Context, version: Version): Line[] {
  const all = changes(version.diff);
  const lines = all.slice(0, MAX_CHANGES).flatMap((c) =>
    t.lines([c.before, { text: c.changed, bold: c.op === "added", strike: c.op === "removed" }, c.after], {
      size: 10,
      indent: 16,
      marker: { text: c.op === "added" ? "+" : "−", bold: true },
    }),
  );
  const more = all.length - MAX_CHANGES;
  return more > 0 ? [...lines, ...t.lines({ text: `And ${count(more, "more change")}.`, italic: true }, { size: 10, indent: 16 })] : lines;
}

function versions(context: Context) {
  const { t, data, names } = context;
  const outline = part(
    context,
    "Versions",
    "versions",
    data.versions.length
      ? "A version is saved by hand, when a section’s status changes, when an AI suggestion is approved, when an older version is restored, and every 15 minutes of editing. Under each one is what changed since the version before: − marks a paragraph as it was, with removed words struck through, and + marks it as it became, with new words in bold. Long paragraphs are shortened around the change. The data folder of the ZIP has them in full."
      : "No versions were saved.",
  );
  if (!data.versions.length) return;
  for (const section of data.sections) {
    heading(context, section.title, { id: `versions-${section.id}`, under: outline });
    const own = data.versions.filter((v) => v.section_id === section.id);
    if (!own.length) {
      t.text({ text: "No versions were saved.", italic: true });
      continue;
    }
    wordChart(context, own);
    own.forEach((v, i) => {
      const delta = v.word_count - (own[i - 1]?.word_count ?? 0);
      const sign = delta > 0 ? "+" : "−";
      t.space(10);
      t.need(48);
      const lines = [
        ...t.lines([{ text: versionReason(v, names.version(v.restored_from)), bold: true }, ` by ${names.person(v.author_id)}. ${wordLabel(v.word_count)}${delta && i ? ` (${sign}${Math.abs(delta).toLocaleString("en-GB")})` : ""}.`]),
        ...(changes(v.diff).length ? changeLines(context, v) : t.lines(i ? "The words are the same as in the version before." : "No words yet.", { size: 10 })),
      ];
      t.entry([{ text: `Version ${v.number}`, bold: true }, `\n${formatDateTime(v.created_at)}`], lines, { leading: 14.5 });
    });
    if (own.at(-1)!.steps_hash !== section.steps_hash) {
      t.space(10);
      t.entry({ text: "Now", bold: true }, `${wordLabel(section.word_count)}. The section was edited or annotated after its last version.`);
    }
  }
}

function aiLog(context: Context) {
  const { t, data, names } = context;
  const { ai } = data;
  const n = (test: (a: (typeof ai)[number]) => boolean) => ai.filter(test).length;
  const outline = part(
    context,
    "AI usage log",
    "ai",
    ai.length
      ? `${count(ai.length, "request")}: ${n((a) => a.decision === "approved")} approved, ${n((a) => a.decision === "rejected")} rejected, ${n((a) => a.suggested !== null && !a.decision)} waiting for a decision, ${n((a) => a.suggested === null)} without an answer. A suggestion only reaches the paper if a professor approves it.`
      : "No AI suggestions were requested.",
  );
  ai.forEach((a, i) => {
    heading(context, `${KIND_LABELS[a.kind] ?? a.kind}, in ${names.section(a.section_id)}`, { number: `Request ${i + 1}`, under: outline, size: 14 });
    const row = (label: string, value: Text) => {
      t.entry(label, value);
      t.space(5);
    };
    row("Requested", `${names.person(a.requested_by)}, ${formatDateTime(a.requested_at)}`);
    row("Original", a.original);
    if (a.suggested === null) {
      row("Suggested", { text: "No answer was recorded.", italic: true });
      return;
    }
    row("Suggested", a.suggested);
    row("Model", a.model ?? "Not recorded");
    row("Prompt version", a.prompt_version ?? "Not recorded");
    if (a.answered_at) row("Answered", formatDateTime(a.answered_at));
    row(
      "Decision",
      a.decision
        ? [{ text: "", dot: a.decision === "approved" ? TEAL : RED }, { text: a.decision === "approved" ? " Approved" : " Rejected", bold: true }, ` by ${names.person(a.decided_by)}, ${formatDateTime(a.decided_at!)}`]
        : [{ text: "", dot: OCHRE }, { text: " Waiting for a decision", bold: true }],
    );
    if (a.note) row("Note", a.note);
  });
}

function comments(context: Context) {
  const { t, data, names } = context;
  const resolved = data.comments.filter((c) => c.resolved_at).length;
  const outline = part(
    context,
    "Comments",
    "comments",
    data.comments.length ? `${count(data.comments.length, "thread")}: ${resolved} resolved, ${data.comments.length - resolved} open.` : "No comments were made.",
  );
  let number = 0;
  for (const section of data.sections) {
    const threads = data.comments.filter((c) => c.section_id === section.id);
    if (!threads.length) continue;
    heading(context, section.title, { under: outline });
    threads.forEach((thread, i) => {
      if (i) {
        t.space(12);
        t.need(70);
        t.rule(0.5, MAIN, MAIN_WIDTH);
        t.space(10);
      }
      t.entry(`Thread ${++number}`, t.lines({ text: `“${thread.quoted_text}”`, italic: true }, { indent: 14, bars: [0] }), { leading: 15 });
      t.space(7);
      for (const comment of thread.comments) {
        t.entry([{ text: names.person(comment.author_id), bold: true }, `\n${formatDateTime(comment.created_at)}`], comment.body);
        t.space(7);
      }
      t.entry(
        "",
        thread.resolved_at
          ? [{ text: "", dot: TEAL }, { text: " Resolved", bold: true }, ` by ${names.person(thread.resolved_by)}, ${formatDateTime(thread.resolved_at)}`]
          : [{ text: "", dot: OCHRE }, { text: " Open", bold: true }],
      );
    });
  }
}

function timeline(context: Context) {
  const { t, data, names } = context;
  part(
    context,
    "Timeline",
    "timeline",
    `${count(data.timeline.length, "entry", "entries")}, oldest first, in UTC. On the right is the start of each entry’s hash. The full hashes are in data/timeline.csv in the ZIP.`,
  );
  const { problems } = data.chain;
  if (problems.length) {
    t.entry([{ text: "", dot: RED }, { text: " Problems", bold: true }], problems.map((p) => `Entry ${p.id}: ${p.problem}.`).join("\n"));
    t.space(14);
  }
  const broken = new Set(problems.map((p) => p.id));
  let day = "";
  for (const entry of data.timeline) {
    const today = longDay(entry.created_at);
    if (today !== day) {
      day = today;
      t.space(12);
      t.need(60);
      t.rule(1.5);
      t.space(6);
      t.text({ text: day, bold: true }, { x: 0, width: WIDTH, size: 12 });
      t.space(4);
    }
    const mark: Run[] = broken.has(entry.id) ? [{ text: "", dot: RED }, { text: " " }] : [];
    const hash: Line[] = t.lines(entry.hash.slice(0, 10), { size: 8, width: 60 });
    t.row(
      [
        { x: 0, lines: t.lines(time(entry.created_at), { size: SMALL, width: 40 }) },
        { x: 44, lines: t.lines([...mark, sentence(entry, names)], { size: 10, width: WIDTH - 44 - 70 }) },
        { x: WIDTH, lines: hash, align: "right" },
      ],
      { size: 10, leading: 14 },
    );
    t.space(4);
  }
}

// ---- the two documents

const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

const authorsOf = (data: VivaData, names: Lookups) =>
  data.people.filter((p) => p.role === "student").map((p) => names.person(p.id)).join(", ");

/** The whole package as one PDF. */
export async function vivaPdf(data: VivaData): Promise<Buffer> {
  const names = lookups(data);
  const generated = formatDateTime(data.generated_at);
  const title = `Viva package: ${data.project.title}`;
  const t = new Typesetter({ title, author: authorsOf(data, names), subject: `Generated ${generated}. Latest hash ${data.chain.latest_hash}`, date: new Date(data.generated_at) });
  const context: Context = { t, data, names };

  t.bookmark("Cover");
  cover(context);
  contents(context, [
    { title: "The paper", id: "paper", items: [...data.sections.map((s) => ({ title: s.title, id: `paper-${s.id}` })), ...(data.sections.some((s) => isReferenceSection(s.title)) ? [] : [{ title: REFERENCE_TITLES[data.project.citation_style], id: "references" }])] },
    { title: "Sources", id: "sources" },
    { title: "Versions", id: "versions", items: data.versions.length ? data.sections.map((s) => ({ title: s.title, id: `versions-${s.id}` })) : [] },
    { title: "AI usage log", id: "ai" },
    { title: "Comments", id: "comments" },
    { title: "Timeline", id: "timeline" },
  ]);

  const approved = data.sections.filter((s) => s.status === "approved").length;
  const states = (["ready_for_review", "drafting", "not_started"] as const)
    .map((status) => ({ status, n: data.sections.filter((s) => s.status === status).length }))
    .filter(({ n }) => n)
    .map(({ status, n }) => `${n} ${STATUS_LABELS[status].toLowerCase()}`);
  const words = data.sections.reduce((sum, s) => sum + s.word_count, 0);
  const outline = part(context, "The paper", "paper", `As it stood when this package was generated: ${wordLabel(words)}. ${[`${approved} of ${count(data.sections.length, "section")} approved`, ...states].join(", ")}.`);
  // A long thesis takes seconds. Between parts, let the server answer everyone else.
  for (const draw of [() => paper(context, outline), sources, versions, aiLog, comments, timeline]) {
    await breathe();
    draw(context);
  }
  await breathe();
  return t.finish({ title: data.project.title, foot: `Viva package, generated ${generated}` });
}

/** The paper by itself. */
export function paperPdf(data: VivaData): Promise<Buffer> {
  const names = lookups(data);
  const { title } = data.project;
  const generated = formatDateTime(data.generated_at);
  const t = new Typesetter({ title, author: authorsOf(data, names), subject: `As it stood on ${generated}`, date: new Date(data.generated_at) });
  const context: Context = { t, data, names };
  const size = title.length <= 70 ? 34 : title.length <= 120 ? 27 : 22;
  t.rule(4);
  t.space(12);
  t.text({ text: title, bold: true }, { x: 0, width: WIDTH, size, leading: size * 1.05, tracking: -size * 0.025 });
  t.space(12);
  t.text(authorsOf(data, names) || "No student has joined", { x: 0, width: WIDTH, size: 12 });
  t.space(10);
  t.setPart("Paper");
  paper(context, t.doc.outline);
  if (t.lacks(JSON.stringify([title, data.sections, data.sources]))) {
    t.space(14);
    t.text("Characters this document’s typeface doesn’t have are shown as [?], or as [? ×12] for twelve in a row. The complete text is in data/everything.json.", { size: SMALL });
  }
  return t.finish({ title, foot: `As it stood on ${generated}` });
}
