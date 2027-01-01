import { strToU8, zipSync, type Zippable } from "fflate";
import { REFERENCE_TITLES, isNumbered } from "@/lib/citations";
import { formatDateTime } from "@/lib/format";
import { readPaper, type Block, type TextRun } from "@/lib/viva/paper";
import { authorsOf, nameList, nameOf, referenceHome, referenceNote, referencesOf, supervisorsOf, type PaperData } from "./paper";

/**
 * Writes the paper as a Word document (Office Open XML, ISO 29500). The order of elements inside
 * each other is part of the format: Word refuses a file that has them in another order.
 */

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TYPES = "application/vnd.openxmlformats-officedocument.wordprocessingml";

// Lengths are in twentieths of a point.
const STEP = 440; // one level of a list or quote
const HANG = 480; // later lines of a reference
/** Word's lists have nine levels and count up to this. */
const LEVELS = 9;
const MAX_NUMBER = 32_767;
/** Word reports a damaged file if an address is longer. */
const MAX_LINK = 2_000;

const [BULLETS, NUMBERS, REFERENCES] = [1, 2, 3];

/** Text as XML. Characters XML can't hold, such as control characters and half emoji, are dropped. */
export function escapeXml(text: string): string {
  return text
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Web addresses may hold characters that the stricter rules for links in a document don't allow. */
function linkTarget(href: string): string | null {
  const [address, ...rest] = href.split("#");
  const strict = (part: string) => part.replace(/%(?![0-9a-f]{2})/gi, "%25").replace(/[^\w\-.~:/?@!$&'()*+,;=%[\]]/gu, (c) => encodeURIComponent(c));
  try {
    const target = strict(address) + (rest.length ? `#${strict(rest.join("%23"))}` : "");
    return target.length <= MAX_LINK ? target : null;
  } catch {
    return null; // half a surrogate pair
  }
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
/** Whether text runs from right to left: its first letter decides. */
const isRtl = (text: string) => RTL.test(/\p{L}/u.exec(text)?.[0] ?? "");

/** Everything a paragraph can need. Written in the order the format asks for. */
type Paragraph = { style?: string; list?: { id: number; level: number }; indent?: number; hanging?: number; bidi?: boolean };

function paragraph(content: string, { style, list, indent, hanging, bidi }: Paragraph = {}): string {
  const properties = [
    style && `<w:pStyle w:val="${style}"/>`,
    list && `<w:numPr><w:ilvl w:val="${list.level}"/><w:numId w:val="${list.id}"/></w:numPr>`,
    bidi && "<w:bidi/>",
    indent !== undefined && `<w:ind w:left="${indent}"${hanging ? ` w:hanging="${hanging}"` : ""}/>`,
  ]
    .filter(Boolean)
    .join("");
  return `<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}${content}</w:p>`;
}

function run({ text, bold, italic }: TextRun, link = false): string {
  const properties = [
    link && '<w:rStyle w:val="Hyperlink"/>',
    bold && "<w:b/><w:bCs/>",
    italic && "<w:i/><w:iCs/>",
    isRtl(text) && "<w:rtl/>",
  ]
    .filter(Boolean)
    .join("");
  const content = escapeXml(text.replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, "\n"))
    .split(/([\n\t])/)
    .map((part) => (part === "\n" ? "<w:br/>" : part === "\t" ? "<w:tab/>" : part && `<w:t xml:space="preserve">${part}</w:t>`))
    .join("");
  return content && `<w:r>${properties && `<w:rPr>${properties}</w:rPr>`}${content}</w:r>`;
}

/** The body, and the lists and links it turned out to need. */
class Body {
  readonly parts: string[] = [];
  /** The number each numbered list starts from, and the level it is on. Their ids follow the fixed ones. */
  readonly lists: { start: number; level: number }[] = [];
  readonly links = new Map<string, string>();

  runs(runs: TextRun[]): string {
    return runs
      .map((r) => {
        const target = r.link && linkTarget(r.link);
        const text = run(r, Boolean(target));
        if (!target || !text) return text;
        if (!this.links.has(target)) this.links.set(target, `link${this.links.size + 1}`);
        return `<w:hyperlink r:id="${this.links.get(target)}" w:history="1">${text}</w:hyperlink>`;
      })
      .join("");
  }

  add(runs: TextRun[] | string, options?: Paragraph) {
    const list = typeof runs === "string" ? [{ text: runs }] : runs;
    this.parts.push(paragraph(this.runs(list), { bidi: isRtl(list.map((r) => r.text).join("")), ...options }));
  }

  /**
   * One section's text. Blocks say which number they print, not which list they belong to: a number
   * that follows the one before it on the same level continues that list, any other starts a new one.
   */
  blocks(blocks: Block[]) {
    const open: { id: number; last: number }[] = [];
    for (const { heading, runs, indent, quotes, marker } of blocks) {
      open.length = Math.min(open.length, indent + 1);
      const options: Paragraph = { style: heading ? `Heading${heading}` : quotes.length ? "Quote" : indent ? "ListParagraph" : undefined };
      const level = Math.min(indent, LEVELS) - 1;
      const number = marker && marker !== "•" ? Number.parseInt(marker, 10) : null;
      if (marker === "•") {
        options.list = { id: BULLETS, level };
        delete open[indent];
      } else if (number !== null && number >= 0 && number <= MAX_NUMBER) {
        if (open[indent]?.last !== number - 1) {
          this.lists.push({ start: number, level });
          open[indent] = { id: REFERENCES + this.lists.length, last: number };
        }
        open[indent].last = number;
        options.list = { id: open[indent].id, level };
      } else if (indent && !(quotes.length && indent === 1)) options.indent = indent * STEP;

      // A number that Word can't count to is typed in front instead.
      this.add(marker && !options.list ? [{ text: `${marker} ` }, ...runs] : runs, options);
    }
  }

  references(data: PaperData) {
    const list = referencesOf(data);
    const numbered = isNumbered(data.project.citation_style);
    if (!list.length) this.add([{ text: "No approved sources.", italic: true }]);
    for (const { segments } of list) this.add(segments, { style: "Bibliography", ...(numbered && { list: { id: REFERENCES, level: 0 } }) });
    this.add(referenceNote(data), { style: "Note" });
  }
}

const font = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>';
const size = (halfPoints: number) => `<w:sz w:val="${halfPoints}"/><w:szCs w:val="${halfPoints}"/>`;
const style = (id: string, name: string, paragraphProperties: string, runProperties = "", { next, primary = true }: { next?: string; primary?: boolean } = {}) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${next ? `<w:next w:val="${next}"/>` : ""}${primary ? "<w:qFormat/>" : ""}` +
  `<w:pPr>${paragraphProperties}</w:pPr>${runProperties && `<w:rPr>${runProperties}</w:rPr>`}</w:style>`;
const headingStyle = (level: number, halfPoints: number, before: number) =>
  style(`Heading${level}`, `heading ${level}`, `<w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="120" w:line="264" w:lineRule="auto"/><w:outlineLvl w:val="${level - 1}"/>`, `<w:b/><w:bCs/>${size(halfPoints)}`, { next: "Normal" });

const STYLES = `${HEAD}<w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr>${font}${size(24)}<w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
<w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/></w:style>
${style("Title", "Title", '<w:keepLines/><w:spacing w:before="0" w:after="240" w:line="240" w:lineRule="auto"/>', `<w:b/><w:bCs/>${size(52)}`, { next: "Normal" })}
${style("Subtitle", "Subtitle", '<w:spacing w:after="60" w:line="276" w:lineRule="auto"/>', "", { next: "Normal" })}
${headingStyle(1, 34, 480)}
${headingStyle(2, 28, 320)}
${headingStyle(3, 25, 240)}
${style("ListParagraph", "List Paragraph", `<w:spacing w:after="80"/><w:ind w:left="${STEP}"/>`)}
${style("Quote", "Quote", `<w:pBdr><w:left w:val="single" w:sz="12" w:space="10" w:color="auto"/></w:pBdr><w:ind w:left="${STEP}"/>`)}
${style("Bibliography", "Bibliography", `<w:keepLines/><w:spacing w:after="120" w:line="276" w:lineRule="auto"/><w:ind w:left="${HANG}" w:hanging="${HANG}"/>`)}
${style("Note", "Note", '<w:spacing w:before="240" w:line="264" w:lineRule="auto"/>', size(19))}
${style("Footer", "footer", '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>', size(20), { primary: false })}
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr><w:color w:val="1F3BC8"/><w:u w:val="single"/></w:rPr></w:style>
</w:styles>`;

function numbering(lists: Body["lists"], referenceLabel: string): string {
  const level = (n: number, format: string, text: string, left: number, hanging: number) =>
    `<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="${hanging}"/></w:pPr></w:lvl>`;
  const nested = (format: string, text: (n: number) => string) =>
    Array.from({ length: LEVELS }, (_, n) => level(n, format, text(n), (n + 1) * STEP, STEP)).join("");
  const abstract = (id: number, type: string, levels: string) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="${type}"/>${levels}</w:abstractNum>`;
  const num = (id: number, base: number, override = "") => `<w:num w:numId="${id}"><w:abstractNumId w:val="${base}"/>${override}</w:num>`;
  return `${HEAD}<w:numbering ${W}>
${abstract(BULLETS, "hybridMultilevel", nested("bullet", () => "•"))}
${abstract(NUMBERS, "multilevel", nested("decimal", (n) => `%${n + 1}.`))}
${abstract(REFERENCES, "singleLevel", level(0, "decimal", referenceLabel, HANG, HANG))}
${num(BULLETS, BULLETS)}
${num(NUMBERS, NUMBERS)}
${num(REFERENCES, REFERENCES)}
${lists.map(({ start, level: n }, i) => num(REFERENCES + 1 + i, NUMBERS, `<w:lvlOverride w:ilvl="${n}"><w:startOverride w:val="${start}"/></w:lvlOverride>`)).join("\n")}
</w:numbering>`;
}

const SETTINGS = `${HEAD}<w:settings ${W}><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

const FOOTER = `${HEAD}<w:ftr ${W}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;

const CONTENT_TYPES = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${TYPES}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${TYPES}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${TYPES}.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="${TYPES}.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="${TYPES}.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;

const relationships = (list: { id: string; type: string; target: string; external?: boolean }[]) =>
  `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map(({ id, type, target, external }) => `<Relationship Id="${id}" Type="${type}" Target="${escapeXml(target)}"${external ? ' TargetMode="External"' : ""}/>`)
    .join("")}</Relationships>`;

/** The files inside the document, by name. */
export function docxParts(data: PaperData): Record<string, string> {
  const { title, citation_style } = data.project;
  const body = new Body();
  const authors = authorsOf(data);
  const supervisors = supervisorsOf(data);
  const stood = `As it stood on ${formatDateTime(data.generated_at)}`;

  body.add(title, { style: "Title" });
  body.add([{ text: nameList(authors) || "No student has joined", bold: true }], { style: "Subtitle" });
  if (supervisors.length) body.add(`Supervised by ${nameList(supervisors)}`, { style: "Subtitle" });
  body.add(stood, { style: "Subtitle" });

  const home = referenceHome(data.sections);
  for (const section of data.sections) {
    body.add(section.title, { style: "Heading1" });
    const blocks = readPaper(section.content);
    body.blocks(blocks);
    if (section === home) body.references(data);
    else if (!blocks.length) body.add([{ text: "This section has no text yet.", italic: true }]);
  }
  if (!home) {
    body.add(REFERENCE_TITLES[citation_style], { style: "Heading1" });
    body.references(data);
  }

  const created = new Date(data.generated_at).toISOString().replace(/\.\d+Z$/, "Z");
  const label = citation_style === "ieee" ? "[%1]" : "%1.";
  return {
    "[Content_Types].xml": CONTENT_TYPES,
    "_rels/.rels": relationships([
      { id: "rId1", type: `${RELS}/officeDocument`, target: "word/document.xml" },
      { id: "rId2", type: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", target: "docProps/core.xml" },
      { id: "rId3", type: `${RELS}/extended-properties`, target: "docProps/app.xml" },
    ]),
    "docProps/core.xml": `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(title)}</dc:title><dc:subject>${escapeXml(stood)}</dc:subject><dc:creator>${escapeXml(authors.map(nameOf).join("; "))}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${created}</dcterms:modified></cp:coreProperties>`,
    "docProps/app.xml": `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>ResearchMate</Application></Properties>`,
    "word/document.xml": `${HEAD}<w:document ${W}><w:body>${body.parts.join("\n")}<w:sectPr><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    "word/styles.xml": STYLES,
    "word/numbering.xml": numbering(body.lists, label),
    "word/settings.xml": SETTINGS,
    "word/footer1.xml": FOOTER,
    "word/_rels/document.xml.rels": relationships([
      { id: "styles", type: `${RELS}/styles`, target: "styles.xml" },
      { id: "numbering", type: `${RELS}/numbering`, target: "numbering.xml" },
      { id: "settings", type: `${RELS}/settings`, target: "settings.xml" },
      { id: "footer", type: `${RELS}/footer`, target: "footer1.xml" },
      ...[...body.links].map(([target, id]) => ({ id, type: `${RELS}/hyperlink`, target, external: true })),
    ]),
  };
}

/** The paper as a .docx file. */
export function paperDocx(data: PaperData): Uint8Array {
  const files: Zippable = {};
  for (const [name, content] of Object.entries(docxParts(data))) files[name] = strToU8(content);
  return zipSync(files, { mtime: new Date(data.generated_at) });
}
