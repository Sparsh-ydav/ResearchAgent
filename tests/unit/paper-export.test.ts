import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { Json } from "@/lib/database.types";
import { docxParts, escapeXml, paperDocx } from "@/lib/paper-export/docx";
import { loadPaper } from "@/lib/paper-export/load";
import { attachment, authorsOf, paperFileName, referenceNote, type PaperData } from "@/lib/paper-export/paper";
import { paperPdf, vivaPdf } from "@/lib/viva/document";
import { pdfText } from "../pdf-text";
import { PROF, PROJECT, STUDENT, chain, doc, emptyData, id, paragraph, section, source, text } from "./viva-fixture";

const student = { id: STUDENT, name: "Jun Sato", email: "jun@example.org", role: "student" as const, joined_at: "2026-11-02T09:00:00+00:00" };
const paper = (content: Json, extra: Partial<PaperData> = {}): PaperData => ({
  ...emptyData({ people: [...emptyData().people, student], sections: [section(1, "Introduction", content)] }),
  ...extra,
});
const documentOf = (data: PaperData) => docxParts(data)["word/document.xml"];
const list = (type: "bulletList" | "orderedList", items: Json[][], start?: number): Json => ({
  type,
  ...(start !== undefined && { attrs: { start } }),
  content: items.map((content) => ({ type: "listItem", content })),
});

/** Throws unless every tag is closed in order and every attribute and character is allowed. */
function wellFormed(xml: string) {
  expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n')).toBe(true);
  expect(xml).not.toMatch(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u);
  const open: string[] = [];
  let roots = 0;
  const rest = xml.slice(xml.indexOf("?>") + 2).replace(/<(\/?)([\w:]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>/g, (_, close: string, name: string, attributes: string, alone: string) => {
    const names = [...attributes.matchAll(/([\w:]+)="/g)].map((m) => m[1]);
    expect(new Set(names).size).toBe(names.length);
    if (close) expect(open.pop()).toBe(name);
    else {
      if (!open.length) roots++;
      if (!alone) open.push(name);
    }
    return "";
  });
  expect(open).toEqual([]);
  expect(roots).toBe(1);
  expect(rest).not.toMatch(/[<>]/);
  expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/);
}

/** What each paragraph says, with its style, list and indent. */
function paragraphs(xml: string) {
  return [...xml.matchAll(/<w:p>([\s\S]*?)<\/w:p>/g)].map(([, p]) => ({
    text: p.replace(/<w:br\/>/g, "\n").replace(/<w:tab\/>/g, "\t").replace(/<[^>]+>/g, ""),
    style: /<w:pStyle w:val="(\w+)"/.exec(p)?.[1],
    list: /<w:numId w:val="(\d+)"/.exec(p)?.[1],
    level: /<w:ilvl w:val="(\d+)"/.exec(p)?.[1],
  }));
}

describe("the Word document", () => {
  it("has every part Word needs, each of them well formed", () => {
    const files = unzipSync(paperDocx(paper(doc(paragraph(text("Hello"))))));
    expect(Object.keys(files)[0]).toBe("[Content_Types].xml");
    const types = strFromU8(files["[Content_Types].xml"]);
    for (const [name, bytes] of Object.entries(files)) {
      wellFormed(strFromU8(bytes));
      if (!name.endsWith(".rels") && name !== "[Content_Types].xml") expect(types).toContain(`PartName="/${name}"`);
    }
    for (const [, target] of strFromU8(files["word/_rels/document.xml.rels"]).matchAll(/Target="([^":]+)"/g)) expect(files).toHaveProperty([`word/${target}`]);
    expect(strFromU8(files["word/footer1.xml"])).toContain(" PAGE ");
    expect(strFromU8(files["docProps/core.xml"])).toContain("<dc:title>Soil microbes</dc:title>");
    expect(strFromU8(files["docProps/core.xml"])).toContain("<dc:creator>Jun Sato</dc:creator>");
    expect(strFromU8(files["docProps/core.xml"])).toContain(">2026-11-02T12:00:00Z</dcterms:created>");
  });

  it("uses only styles that it defines", () => {
    const parts = docxParts(paper(doc({ type: "heading", attrs: { level: 2 }, content: [text("A")] }, { type: "heading", attrs: { level: 3 }, content: [text("B")] }, { type: "blockquote", content: [paragraph(text("q"))] }, list("bulletList", [[paragraph(text("x"))]])), { sources: [source(1, "S")] }));
    const defined = new Set([...parts["word/styles.xml"].matchAll(/w:styleId="(\w+)"/g)].map((m) => m[1]));
    const used = new Set([...`${parts["word/document.xml"]}${parts["word/footer1.xml"]}`.matchAll(/<w:[pr]Style w:val="(\w+)"/g)].map((m) => m[1]));
    for (const name of ["Title", "Heading1", "Heading2", "Heading3", "Quote", "ListParagraph", "Bibliography", "Hyperlink", "Footer"]) expect(used).toContain(name);
    for (const name of used) expect(defined).toContain(name);
  });

  it("starts with the title, the authors, the supervisor and the date", () => {
    expect(paragraphs(documentOf(paper(doc()))).slice(0, 5)).toMatchObject([
      { text: "Soil microbes", style: "Title" },
      { text: "Jun Sato", style: "Subtitle" },
      { text: "Supervised by Ada Okafor", style: "Subtitle" },
      { text: "As it stood on 2 Nov 2026, 12:00 UTC", style: "Subtitle" },
      { text: "Introduction", style: "Heading1" },
    ]);
  });

  it("escapes text everywhere and drops what XML can't hold", () => {
    const nasty = `<b>&amp; "q" 'a' ]]> \u0000\u0008\u000b\ufffe\ud800 end`;
    const parts = docxParts({ ...paper(doc(paragraph(text(nasty))), { sources: [source(1, nasty, { authors: nasty })] }), project: { title: nasty, citation_style: "apa" }, sections: [section(1, nasty, doc(paragraph(text(nasty))))] });
    Object.values(parts).forEach(wellFormed);
    expect(parts["word/document.xml"]).toContain("&lt;b&gt;&amp;amp; &quot;q&quot; 'a' ]]&gt; ");
    expect(escapeXml("a\u0000b\ud800c\udc00d\uffffe🌱")).toBe("abcde🌱");
  });

  it("keeps bold, italic, line breaks, tabs and spaces", () => {
    const xml = documentOf(paper(doc(paragraph(text(" One "), text("two", { type: "bold" }), text(" three", { type: "bold" }, { type: "italic" }), { type: "hardBreak" }, text("a\tb")))));
    expect(xml).toContain('<w:r><w:t xml:space="preserve"> One </w:t></w:r><w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:t xml:space="preserve">two</w:t></w:r>');
    expect(xml).toContain('<w:rPr><w:b/><w:bCs/><w:i/><w:iCs/></w:rPr><w:t xml:space="preserve"> three</w:t></w:r>');
    expect(xml).toContain('<w:br/><w:t xml:space="preserve">a</w:t><w:tab/><w:t xml:space="preserve">b</w:t>');
  });

  it("links words, once per address, and never to anything unsafe or too long", () => {
    const to = (href: string) => ({ type: "link", attrs: { href } });
    const parts = docxParts(
      paper(doc(paragraph(
        text("one", to("https://example.org/?a=1&b=2")), text(" and "), text("two", to("https://example.org/?a=1&b=2")),
        text("bad", to("javascript:alert(1)")), text("long", to(`https://example.org/${"x".repeat(3000)}`)),
        text("odd", to("https://example.org/100%/a|b#c#d")), text("post", to("mailto:jun@example.org")),
      ))),
    );
    const rels = parts["word/_rels/document.xml.rels"];
    expect(rels.match(/TargetMode="External"/g)).toHaveLength(3);
    expect(rels).toContain('Target="https://example.org/?a=1&amp;b=2" TargetMode="External"');
    expect(rels).toContain('Target="https://example.org/100%25/a%7Cb#c%23d"');
    expect(rels).toContain('Target="mailto:jun@example.org"');
    const ids = new Set([...rels.matchAll(/ Id="(\w+)"/g)].map((m) => m[1]));
    for (const [, rid] of parts["word/document.xml"].matchAll(/r:id="(\w+)"/g)) expect(ids).toContain(rid);
    expect(paragraphs(parts["word/document.xml"])[5].text).toBe("one and twobadlongoddpost");
  });

  it("makes real lists: nested, starting anywhere, each counting for itself", () => {
    const xml = docxParts(
      paper(doc(
        list("orderedList", [[paragraph(text("a")), paragraph(text("more of a")), list("orderedList", [[paragraph(text("a1"))], [paragraph(text("a2"))]])], [paragraph(text("b")), list("bulletList", [[paragraph(text("dot"))]])], [paragraph(text("c")), list("orderedList", [[paragraph(text("c1"))]])]]),
        paragraph(text("Between")),
        list("orderedList", [[paragraph(text("again"))]], 7),
        list("orderedList", [[paragraph(text("far"))]], 99999),
      )),
    );
    const items = paragraphs(xml["word/document.xml"]).slice(5, 17);
    const of = (name: string) => items.find((p) => p.text === name)!;
    expect(of("a")).toMatchObject({ style: "ListParagraph", level: "0" });
    expect(of("more of a")).toMatchObject({ style: "ListParagraph", list: undefined });
    expect(of("b").list).toBe(of("a").list);
    expect(of("c").list).toBe(of("a").list);
    expect(of("a1")).toMatchObject({ level: "1" });
    expect(of("a2").list).toBe(of("a1").list);
    expect(of("dot")).toMatchObject({ list: "1", level: "1" });
    expect(new Set([of("a").list, of("a1").list, of("c1").list, of("again").list]).size).toBe(4);
    expect(of("99999. far").list).toBeUndefined();
    expect(xml["word/numbering.xml"]).toContain(`<w:num w:numId="${of("again").list}"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="7"/>`);
    const defined = new Set([...xml["word/numbering.xml"].matchAll(/w:numId="(\d+)"/g)].map((m) => m[1]));
    for (const item of items) if (item.list) expect(defined).toContain(item.list);
  });

  it("never lists comments or suggestions", () => {
    const xml = Object.values(docxParts(paper(doc(paragraph(text("a "), text("b", { type: "comment", attrs: { id: id(1) } }), text(" c", { type: "suggestion", attrs: { id: id(2) } })))))).join("");
    expect(xml).toContain('<w:t xml:space="preserve">a b c</w:t>');
    expect(xml).not.toContain(id(1));
    expect(xml).not.toContain(id(2));
  });

  it("keeps scripts of every direction, and marks those that run from right to left", () => {
    const xml = documentOf(paper(doc(paragraph(text("سلام می‌خواهم world")), paragraph(text("微生物 🌱 é e\u0301")))));
    expect(xml).toContain('<w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:rtl/></w:rPr><w:t xml:space="preserve">سلام می‌خواهم world</w:t>');
    expect(xml).toContain('<w:p><w:r><w:t xml:space="preserve">微生物 🌱 é e\u0301</w:t>');
  });

  it("lists approved sources, in the paper's own References section if it has one", () => {
    const sources = [source(1, "A book", { authors: "Okafor, N.", year: 2019 }), source(2, "Doubtful", { status: "questioned" }), source(3, "Gone", { withdrawn_at: "2026-11-02T09:00:00+00:00" })];
    const apa = paper(doc(), { sources, sections: [section(1, "References", doc(paragraph(text("My own.")))), section(2, "Appendix")] });
    const shown = paragraphs(documentOf(apa)).slice(4);
    expect(shown.map((p) => p.text)).toEqual(["References", "My own.", "Okafor, N. (2019). A book. https://example.org/", referenceNote(apa), "Appendix", "This section has no text yet."]);
    expect(shown[2].style).toBe("Bibliography");
    expect(referenceNote(apa)).toContain("2 sources were left out: 1 questioned, 1 withdrawn.");
    expect(documentOf(apa)).toContain('<w:i/><w:iCs/></w:rPr><w:t xml:space="preserve">A book.</w:t>');

    const ieee = docxParts(paper(doc(), { sources, project: { title: "T", citation_style: "ieee" } }));
    expect(paragraphs(ieee["word/document.xml"]).find((p) => p.style === "Bibliography")).toMatchObject({ list: "3", level: "0" });
    expect(ieee["word/numbering.xml"]).toContain('<w:lvlText w:val="[%1]"/>');
  });

  it("works for an empty paper and for damaged content", () => {
    for (const sections of [[], [section(1, "A", null)], [section(1, "A", { type: "doc", content: [null, 5, { type: "strange", content: [text("kept")] }] } as Json)]]) {
      const parts = docxParts(paper(doc(), { people: [], sections }));
      Object.values(parts).forEach(wellFormed);
      expect(paragraphs(parts["word/document.xml"])[1].text).toBe("No student has joined");
    }
  });
});

describe("who wrote it", () => {
  const gone = { ...student, id: id(9), name: "Lea Brandt", left_at: "2026-11-03T09:00:00+00:00" };
  it("credits people who left only if they wrote something", () => {
    const people = [...emptyData().people, student, gone];
    expect(authorsOf({ people, timeline: [] }).map((p) => p.name)).toEqual(["Jun Sato"]);
    expect(authorsOf({ people, timeline: [{ actor_id: gone.id, event_type: "section.edited" }] }).map((p) => p.name)).toEqual(["Jun Sato", "Lea Brandt"]);
  });
  it("says on the package's cover that someone left", async () => {
    expect(pdfText(await vivaPdf(emptyData({ people: [...emptyData().people, gone], timeline: chain([{ type: "project.created", actor: PROF }]) })))).toContain("Lea Brandt jun@example.org, left 3 Nov 2026");
  });
});

it("tells the reader of the PDF where the complete text is", async () => {
  const pdf = pdfText(await paperPdf(paper(doc(paragraph(text("微生物")))), "the Word download"));
  expect(pdf).toContain("Supervised by Ada Okafor");
  expect(pdf).toContain("The complete text is in the Word download.");
});

it("makes safe file names", () => {
  expect(paperFileName('A/B: "C"\u202e..\n', "2026-12-30T10:00:00Z", "pdf")).toBe("A B C, 2026-12-30.pdf");
  expect(paperFileName("///", "2026-12-30T10:00:00Z", "docx")).toBe("Paper, 2026-12-30.docx");
  expect(attachment('Größe 微 "x"\\, 1.pdf')).toBe(`attachment; filename="Gro_e _ _x__, 1.pdf"; filename*=UTF-8''Gr%C3%B6%C3%9Fe%20%E5%BE%AE%20%22x%22%5C%2C%201.pdf`);
});

describe("loading", () => {
  type Row = Record<string, unknown>;
  /** Answers queries from these rows, the way the database does for one member. */
  function database(tables: Record<string, Row[]>) {
    return {
      from: (table: string) => {
        let found = tables[table] ?? [];
        const query = {
          select: () => query,
          order: () => query,
          eq: (column: string, value: unknown) => ((found = found.filter((r) => r[column] === value)), query),
          in: (column: string, values: unknown[]) => ((found = found.filter((r) => values.includes(r[column]))), query),
          limit: (n: number) => ((found = found.slice(0, n)), query),
          maybeSingle: async () => ({ data: found[0] ?? null, error: null }),
          then: (done: (answer: unknown) => void) => done({ data: found, error: null }),
        };
        return query;
      },
    } as unknown as Parameters<typeof loadPaper>[0];
  }
  const LEFT = id(9);
  const tables = {
    projects: [{ id: PROJECT, title: "Soil microbes", citation_style: "apa" }],
    project_members: [
      { project_id: PROJECT, user_id: PROF, role: "professor", users: { display_name: "Ada Okafor", email: "ada@example.org" } },
      { project_id: PROJECT, user_id: STUDENT, role: "student", users: { display_name: "", email: "jun@example.org" } },
    ],
    sections: [{ project_id: PROJECT, id: id(1), title: "Introduction", content: doc(paragraph(text("Hi"))), status: "drafting", word_count: 1, last_edited_at: null }],
    sources: [],
    activity_log: [
      { project_id: PROJECT, event_type: "member.left", entity_id: LEFT, actor_id: LEFT, created_at: "2026-11-03T09:00:00+00:00" },
      { project_id: PROJECT, event_type: "member.removed", entity_id: id(8), actor_id: PROF, created_at: "2026-11-03T09:00:00+00:00" },
      { project_id: PROJECT, event_type: "section.edited", entity_id: id(1), actor_id: LEFT, created_at: "2026-11-02T09:00:00+00:00" },
    ],
    users: [{ id: LEFT, display_name: "Lea Brandt", email: null }, { id: id(8), display_name: "By mistake", email: null }],
  };

  it("gives a member the paper, its people, and those who wrote part of it before they left", async () => {
    const data = (await loadPaper(database(tables), PROJECT, STUDENT))!;
    expect(data.role).toBe("student");
    expect(authorsOf(data).map((p) => p.id)).toEqual([STUDENT, LEFT]);
    expect(data.sections).toHaveLength(1);
    expect(documentOf(data)).toContain("jun@example.org and Lea Brandt");
  });
  it("gives nobody else anything", async () => {
    expect(await loadPaper(database(tables), PROJECT, id(7))).toBeNull();
    expect(await loadPaper(database({}), PROJECT, STUDENT)).toBeNull();
    expect(await loadPaper(database(tables), "not-an-id", STUDENT)).toBeNull();
  });
});
