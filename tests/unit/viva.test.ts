import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { Json } from "@/lib/database.types";
import { paperPdf, vivaPdf } from "@/lib/viva/document";
import { downloadName } from "@/lib/viva/names";
import { buildPackage, csv, dataFiles } from "@/lib/viva/package";
import { readPaper } from "@/lib/viva/paper";
import { changes, hashedTime, lookups, sentence } from "@/lib/viva/text";
import { clean } from "@/lib/viva/typeset";
import type { VivaData } from "@/lib/viva/types";
import { pdfPages, pdfText } from "../pdf-text";
import { PROF, STUDENT, ai, chain, doc, emptyData, id, paragraph, section, source, text, thread, version } from "./viva-fixture";

const student = { id: STUDENT, name: "Jun Sato", email: "jun@example.org", role: "student" as const, joined_at: "2026-11-02T09:00:00+00:00" };
const withStudent = (extra: Partial<VivaData> = {}) => emptyData({ people: [...emptyData().people, student], ...extra });

describe("the paper", () => {
  it("reads headings, bold, italic, lists, quotes, links and line breaks", () => {
    const blocks = readPaper(
      doc(
        { type: "heading", attrs: { level: 3 }, content: [text("Title")] },
        paragraph(text("One "), text("two", { type: "bold" }, { type: "italic" }), { type: "hardBreak" }, text("three", { type: "link", attrs: { href: "https://example.org" } })),
        { type: "orderedList", attrs: { start: 4 }, content: [{ type: "listItem", content: [paragraph(text("a")), paragraph(text("b"))] }, { type: "listItem", content: [paragraph(text("c"))] }] },
        { type: "blockquote", content: [paragraph(text("q"))] },
        { type: "paragraph" },
      ),
    );
    expect(blocks).toEqual([
      { heading: 3, runs: [{ text: "Title" }], indent: 0, quotes: [] },
      { runs: [{ text: "One " }, { text: "two", bold: true, italic: true }, { text: "\n" }, { text: "three", link: "https://example.org/" }], indent: 0, quotes: [] },
      { runs: [{ text: "a" }], indent: 1, quotes: [], marker: "4." },
      { runs: [{ text: "b" }], indent: 1, quotes: [] },
      { runs: [{ text: "c" }], indent: 1, quotes: [], marker: "5." },
      { runs: [{ text: "q" }], indent: 1, quotes: [1] },
    ]);
  });

  it("ignores comment and suggestion marks, and drops links that aren't safe", () => {
    const blocks = readPaper(doc(paragraph(text("a "), text("b", { type: "comment", attrs: { id: id(1) } }), text("c", { type: "suggestion", attrs: { id: id(2) } }), text("d", { type: "link", attrs: { href: "javascript:alert(1)" } }))));
    expect(blocks[0].runs).toEqual([{ text: "a bcd" }]);
  });

  it("survives malformed and very deep content", async () => {
    for (const bad of [null, 5, "x", [], {}, { type: "doc", content: [null, 3, { type: "paragraph", content: "no" }, { type: "text", text: 7 }] }]) expect(readPaper(bad)).toEqual([]);
    let deep: Json = paragraph(text("bottom"));
    for (let i = 0; i < 3000; i++) deep = { type: "blockquote", content: [deep] };
    const files = await buildPackage(withStudent({ sections: [section(1, "Deep", doc(deep, paragraph(text("After it"))))] }));
    expect(pdfText(unzipSync(files)["paper.pdf"])).toContain("After it");
  });
});

describe("changes", () => {
  it("shows only the words that differ, with some context", () => {
    const long = "word ".repeat(100);
    expect(changes([{ op: "removed", line: 1, text: `${long}was small in ${long}` }, { op: "added", line: 1, text: `${long}was modest in ${long}` }])).toEqual([
      { op: "removed", before: expect.stringMatching(/^… word .*word was $/), changed: "small", after: expect.stringMatching(/^ in word.* …$/) },
      { op: "added", before: expect.stringMatching(/^… word .*word was $/), changed: "modest", after: expect.stringMatching(/^ in word.* …$/) },
    ]);
  });
  it("shows a new paragraph whole, up to a limit", () => {
    expect(changes([{ op: "added", line: 1, text: "New." }])).toEqual([{ op: "added", before: "", changed: "New.", after: "" }]);
    expect(changes([{ op: "added", line: 1, text: "x".repeat(5000) }])[0].changed.length).toBeLessThan(700);
    expect(changes(null as never)).toEqual([]);
  });
});

describe("timeline sentences", () => {
  const names = lookups(withStudent({ sections: [section(1, "Introduction")] }));
  const say = (type: string, payload: Json = {}, actor: string | null = STUDENT) => sentence(chain([{ type, payload, actor }])[0], names);

  it("reads well for each kind of entry", () => {
    expect(say("section.edited", { title: "Introduction", word_count: 1 })).toBe("Jun Sato edited “Introduction” (1 word).");
    expect(say("section.status_changed", { title: "Introduction", from: "approved", to: "drafting", reason: "edited" })).toBe("“Introduction” went from approved to drafting because Jun Sato edited it.");
    expect(say("project.updated", { deadline: { from: null, to: "2027-06-01" }, description: { changed: true } }, PROF)).toBe("Ada Okafor changed the deadline from none to 1 Jun 2027, and the description.");
    expect(say("source.reviewed", { title: "S", to: "questioned", note: "Who?" }, PROF)).toBe("Ada Okafor marked the source “S” as questioned. Note: “Who?”");
    expect(say("suggestion.created", { requested_by: STUDENT, model: "m-1", suggested: "New" }, null)).toBe("The AI (m-1) answered Jun Sato with “New”.");
    expect(say("comment.resolved", { section_id: id(1), quoted_text: "Q" }, PROF)).toBe("Ada Okafor resolved the comment on “Q” in “Introduction”.");
  });
  it("never fails, whatever the payload", () => {
    const types = ["project.created", "project.updated", "invite.created", "member.joined", "section.defaults_added", "section.added", "section.moved", "section.edited", "section.status_changed", "source.added", "source.reviewed", "comment.thread_opened", "comment.replied", "comment.resolved", "comment.reopened", "suggestion.requested", "suggestion.created", "suggestion.approved", "suggestion.rejected", "version.saved", "viva.generated", "something.new"];
    for (const type of types) for (const payload of [{}, null, [], { title: 5, titles: 5, note: {}, from: null }] as Json[]) expect(say(type, payload)).toMatch(/\S/);
  });
});

describe("csv", () => {
  it("disarms formulas and quotes everything", () => {
    const bad = ["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "\r=1", "  =1", "\n=1", "＝1"];
    const out = csv(bad.map((a) => ({ a })), ["a"]);
    for (const value of bad) expect(out).toContain(`"'${value}"`);
    expect(csv([{ a: 'say "hi", a;=1\nb', b: -3, c: null }], ["a", "b", "c"])).toBe('\ufeff"a","b","c"\r\n"say ""hi"", a;=1\nb",-3,""\r\n');
  });
});

it("restores the decimals of a hashed time", () => {
  expect(hashedTime("2026-12-30T10:00:00+00:00")).toBe("2026-12-30T10:00:00.000000Z");
  expect(hashedTime("2026-12-30T10:00:00.1234+00:00")).toBe("2026-12-30T10:00:00.123400Z");
  expect(hashedTime("2026-12-30T12:00:00.5+02:00")).toBe("2026-12-30T10:00:00.500000Z");
});

it("makes safe names for downloads", () => {
  expect(downloadName('A/B: "C"\u202e..\n', "2026-12-30T10:00:00+00:00")).toBe("Viva package, A B C, 2026-12-30");
  expect(downloadName("///", "2026-12-30T10:00:00+00:00")).toBe("Viva package, 2026-12-30");
});

it("cleans text of control, reordering and broken characters", () => {
  expect(clean("a\u0000b\u202ec\ud800d\r\ne\u200b\tf")).toBe("abcd\ne f");
});

describe("the PDF", () => {
  it("sets an empty project", async () => {
    const data = emptyData({ sections: [] });
    const pages = pdfPages(await vivaPdf(data));
    const all = pages.join("\n");
    expect(pages[0]).toContain("Soil microbes");
    expect(pages[0]).toContain("The activity log is intact.");
    expect(pages[0]).toContain(data.chain.latest_hash);
    for (const line of ["No approved sources.", "No sources were added.", "No versions were saved.", "No AI suggestions were requested.", "No comments were made.", "No student has joined"]) expect(all).toContain(line);
    expect(pages.at(-1)).toContain(`${pages.length} of ${pages.length}`);
  });

  it("says so when the chain is broken", async () => {
    const data = emptyData();
    data.chain.problems = [{ id: 1, problem: "hash does not match row contents" }];
    const all = pdfText(await vivaPdf(data));
    expect(all).toContain("The activity log has 1 problem.");
    expect(all).toContain("Entry 1: hash does not match row contents.");
    expect(all).not.toContain("intact");
  });

  it("has every AI request, comment, source and version", async () => {
    const intro = section(1, "Introduction", doc(paragraph(text("The effect was modest."))), { word_count: 4 });
    const all = pdfText(
      await vivaPdf(
        withStudent({
          sections: [intro],
          sources: [source(1, "Approved one"), source(2, "Questioned one", { status: "questioned", review_note: "Who wrote it?" }), source(3, "Pending one", { status: "pending", reviewed_at: null, reviewed_by: null })],
          versions: [version(1, id(1), { reason: "suggestion", diff: [{ op: "removed", line: 1, text: "The effect was small." }, { op: "added", line: 1, text: "The effect was modest." }] })],
          ai: [
            ai(1, id(1), { original: "was small", suggested: "was modest", decision: "approved", decided_by: PROF, decided_at: "2026-11-02T10:00:00+00:00", note: "Better" }),
            ai(2, id(1), { original: "first text", suggested: "refused text", decision: "rejected", decided_by: PROF, decided_at: "2026-11-02T10:00:00+00:00" }),
            ai(3, id(1), { suggested: "undecided text" }),
            ai(4, id(1), { original: "unanswered text", suggested: null, model: null, prompt_version: null, answered_at: null }),
          ],
          comments: [thread(1, id(1), ["Which plots?", "All forty."], { resolved_at: "2026-11-02T10:00:00+00:00", resolved_by: PROF }), thread(2, id(1), ["Still open"])],
        }),
      ),
    );
    for (const part of [
      "4 requests: 1 approved, 1 rejected, 1 waiting for a decision, 1 without an answer",
      "refused text", "undecided text", "unanswered text", "No answer was recorded.", "test-model", "clarity-1", "Better",
      "2 threads: 1 resolved, 1 open", "Which plots?", "All forty.", "Quoted words",
      "Who wrote it?", "2 sources were left out: 1 questioned, 1 waiting for review.",
      "AI suggestion approved by Jun Sato",
    ]) expect(all).toContain(part);
  });

  it("lists only approved sources in the paper", async () => {
    const paper = pdfText(await paperPdf(withStudent({ sources: [source(1, "Approved one"), source(2, "Questioned one", { status: "questioned" })] })));
    expect(paper).toContain("Approved one. (n.d.). https://example.org/");
    expect(paper).not.toContain("Questioned one");
    expect(paper).toContain("1 source was left out: 1 questioned.");
  });

  it("puts the list in the paper's own References section, after what the student wrote there", async () => {
    const paper = pdfText(await paperPdf(withStudent({ sections: [section(1, "References", doc(paragraph(text("My own list.")))), section(2, "Appendix")], sources: [source(1, "Approved one")] })));
    expect(paper.match(/References/g)).toHaveLength(1);
    expect(paper).toMatch(/My own list\..*Approved one\..*Appendix/);
  });

  it("marks characters the typeface lacks instead of failing", async () => {
    const paper = pdfText(await paperPdf(withStudent({ sections: [section(1, "A", doc(paragraph(text("Ünï 微生物 and 🌱 \u0000\u202e\ud800 end"))))] })));
    expect(paper).toContain("Ünï [? ×3] and [?] end");
    expect(paper).toContain("typeface doesn’t have");
  });

  it("keeps long words inside the page and long text complete", async () => {
    const word = "Pneumono".repeat(500);
    const words = Array.from({ length: 3000 }, (_, i) => `w${i}`).join(" ");
    const pages = pdfPages(await paperPdf(withStudent({ sections: [section(1, "Long", doc(paragraph(text(word)), paragraph(text(words))))] })));
    const all = pages.join("\n");
    expect(all.replace(/\s/g, "").match(/Pneumono/g)!.length).toBeGreaterThanOrEqual(490); // a page's head and foot fall inside some
    for (let i = 0; i < 3000; i += 97) expect(all).toMatch(new RegExp(`\\bw${i}\\b`));
    for (const line of all.split("\n")) expect(line.length).toBeLessThan(110);
  });
});

describe("the ZIP", () => {
  const timeline = chain([
    { type: "project.created", actor: PROF, payload: { title: 'Quote " slash \\ é 微 \u2028 \n tab\t', nested: { a: [1, 2, {}], b: null, c: [] } } },
    { type: "suggestion.created", actor: null, payload: { suggested: "=cmd|' /C calc'!A0" } },
    { type: "viva.generated", actor: PROF },
  ]);

  it("has both PDFs and every record as JSON and CSV", async () => {
    const files = unzipSync(await buildPackage(withStudent({ timeline })));
    expect(Object.keys(files).sort()).toEqual(
      ["README.txt", "check-chain.py", "paper.pdf", "viva-package.pdf", "data/chain.json", "data/everything.json", ...["ai-log", "comments", "sources", "timeline", "versions"].flatMap((n) => [`data/${n}.csv`, `data/${n}.json`])].sort(),
    );
    const latest = timeline.at(-1)!.hash;
    expect(JSON.parse(strFromU8(files["data/chain.json"]))).toMatchObject({ latest_hash: latest, entries: 3, problems: [] });
    for (const name of ["README.txt", "data/timeline.csv", "data/timeline.json"]) expect(strFromU8(files[name])).toContain(latest);
    expect(pdfPages(files["viva-package.pdf"])[0]).toContain(latest);
  });

  it("comes with a script that confirms the chain, and notices a change", () => {
    const files = dataFiles(withStudent({ timeline }));
    const dir = mkdtempSync(path.join(tmpdir(), "viva-"));
    try {
      const script = path.join(dir, "check-chain.py");
      const log = path.join(dir, "timeline.json");
      writeFileSync(script, files["check-chain.py"]);
      writeFileSync(log, files["data/timeline.json"]);
      expect(execFileSync("python3", ["-I", script, log], { encoding: "utf8" })).toBe(`3 entries checked, 0 problems\nLatest hash: ${timeline[2].hash}\n`);
      writeFileSync(log, files["data/timeline.json"].replace("project.created", "project.updated"));
      expect(() => execFileSync("python3", ["-I", script, log], { stdio: "pipe" })).toThrow();
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
