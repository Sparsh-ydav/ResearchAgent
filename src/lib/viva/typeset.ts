import path from "node:path";
import PDFDocument from "pdfkit";

/**
 * A small typesetter on top of pdfkit: styled text broken into lines, rows of cells that continue on
 * the next page, headings that stay with what follows, contents and bookmarks.
 */

// ---- the page, in points (A4)
export const PAGE = { width: 595.28, height: 841.89, left: 58, right: 58, top: 84, bottom: 74 };
export const WIDTH = PAGE.width - PAGE.left - PAGE.right;
/** Labels, names and dates stand in a narrow column; the text stands beside it. */
export const ASIDE = 104;
export const MAIN = ASIDE + 16;
export const MAIN_WIDTH = WIDTH - MAIN;
const FLOOR = PAGE.height - PAGE.bottom;

export const INK = "#0f1430";
export const BLUE = "#2340e0";
export const RED = "#f2452d";
export const OCHRE = "#f5ad00";
export const TEAL = "#00a287";

const FONT_DIR = path.join(process.cwd(), "src/assets/fonts");
const FACES = {
  regular: path.join(FONT_DIR, "STIXTwoText-Regular.ttf"),
  bold: path.join(FONT_DIR, "STIXTwoText-Bold.ttf"),
  italic: path.join(FONT_DIR, "STIXTwoText-Italic.ttf"),
  boldItalic: path.join(FONT_DIR, "STIXTwoText-BoldItalic.ttf"),
};
type Face = keyof typeof FACES;

export type Run = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  link?: string;
  /** Name of a heading to jump to. */
  goTo?: string;
  /** A coloured dot in place of text. It marks data, and the words beside it say the same. */
  dot?: string;
};
export type Text = string | Run | (string | Run)[];

type Piece = { run: Run; text: string; width: number };
export type Line = {
  pieces: Piece[];
  width: number;
  /** As measured. Drawing uses these too, so the two can't differ. */
  size: number;
  tracking: number;
  indent: number;
  /** Printed to the left of an indented line, such as a bullet. */
  marker?: Piece;
  /** Vertical rules to its left, for quotes. */
  bars?: number[];
};
export type LineOptions = { size?: number; width?: number; indent?: number; tracking?: number; marker?: Text; bars?: number[] };
export type Cell = { x: number; lines: Line[]; align?: "right" };

export const BODY = 10.5;
export const SMALL = 9;

const face = (run: Run): Face => (run.bold ? (run.italic ? "boldItalic" : "bold") : run.italic ? "italic" : "regular");

export class Typesetter {
  readonly doc: PDFKit.PDFDocument;
  /** Distance from the top of the page to the next thing. */
  y = PAGE.top;
  /** The part each page belongs to, printed at its head. The first page has none. */
  private heads: string[] = [];
  private part = "";
  private marks: { page: number; baseline: number; name: string }[] = [];
  private destinations = new Map<string, number>();
  private chunks: Buffer[] = [];
  private done: Promise<Buffer>;
  private covered: Set<number>;

  constructor(info: { title: string; author: string; subject: string; date: Date }) {
    this.doc = new PDFDocument({
      size: [PAGE.width, PAGE.height],
      margin: 0, // every position is worked out here, so pdfkit never breaks a page by itself
      autoFirstPage: false,
      bufferPages: true,
      pdfVersion: "1.7",
      lang: "en",
      displayTitle: true,
      // No default font: pdfkit would open a face again for every word if it were also the default.
      font: null as unknown as string,
      info: { Title: clean(info.title), Author: clean(info.author), Subject: info.subject, Creator: "ResearchMate", Producer: "ResearchMate", CreationDate: info.date, ModDate: info.date },
    });
    this.done = new Promise((resolve, reject) => {
      this.doc.on("data", (chunk: Buffer) => this.chunks.push(chunk));
      this.doc.on("end", () => resolve(Buffer.concat(this.chunks)));
      this.doc.on("error", reject);
    });
    for (const [name, file] of Object.entries(FACES)) this.doc.registerFont(name, file);
    // Characters every face has, so that switching to italic never loses one.
    const sets = Object.keys(FACES).map((name) => {
      this.doc.font(name);
      return new Set((this.doc as unknown as { _font: { font: { characterSet: number[] } } })._font.font.characterSet);
    });
    this.covered = new Set([...sets[0]].filter((code) => sets.every((set) => set.has(code))));
    this.newPage();
  }

  // ---- pages

  newPage() {
    this.doc.addPage();
    this.heads.push(this.part);
    this.y = PAGE.top;
  }

  get pageIndex() {
    return this.heads.length - 1;
  }

  /** Starts a new page unless this much room is left. */
  need(height: number): boolean {
    if (this.y + height <= FLOOR || this.y === PAGE.top) return false;
    this.newPage();
    return true;
  }

  space(height: number) {
    this.y = this.y === PAGE.top ? this.y : this.y + height;
  }

  rule(weight: number, x = 0, width = WIDTH) {
    this.doc.rect(PAGE.left + x, this.y, width, weight).fill(INK);
    this.y += weight;
  }

  // ---- text

  /**
   * What can be printed: no control or invisible characters, and "[?]" in place of any character
   * the typeface lacks ("[? ×12]" for twelve in a row).
   */
  private printable(text: string): string {
    let out = "";
    let missing = 0;
    const flush = () => {
      if (missing) out += missing === 1 ? "[?]" : `[? ×${missing}]`;
      missing = 0;
    };
    for (const char of clean(text)) {
      if (char === "\n" || this.covered.has(char.codePointAt(0)!)) {
        flush();
        out += char;
      } else missing++;
    }
    flush();
    return out;
  }

  /** Whether some of this text can't be printed as it is. */
  lacks(text: string): boolean {
    for (const char of clean(text)) if (char !== "\n" && !this.covered.has(char.codePointAt(0)!)) return true;
    return false;
  }

  private measure(text: string, run: Run, size: number, tracking: number): number {
    if (run.dot) return size;
    return (this.doc.font(face(run)).fontSize(size).widthOfString(text) as number) + text.length * tracking;
  }

  /** Breaks text into lines. Words wider than a whole line are split, after punctuation if possible. */
  lines(text: Text, { size = BODY, width = MAIN_WIDTH, indent = 0, tracking = 0, marker, bars }: LineOptions = {}): Line[] {
    const room = width - indent;
    const out: Line[] = [];
    const blank = (): Line => ({ pieces: [], width: 0, size, tracking, indent, bars });
    let line = blank();
    const measure = (t: string, run: Run) => this.measure(t, run, size, tracking);

    const put = (t: string, run: Run, w = measure(t, run)) => {
      const last = line.pieces.at(-1);
      if (last && last.run === run && !run.dot) last.text += t;
      else line.pieces.push({ run, text: t, width: 0 });
      line.width += w;
    };
    const finish = () => {
      // Spaces at the end of a line would be underlined in a link.
      for (let last = line.pieces.at(-1); last && !last.run.dot; last = line.pieces.at(-1)) {
        last.text = last.text.trimEnd();
        if (last.text) break;
        line.pieces.pop();
      }
      for (const piece of line.pieces) piece.width = measure(piece.text, piece.run);
      line.width = line.pieces.reduce((sum, piece) => sum + piece.width, 0);
      out.push(line);
      line = blank();
    };

    // A word may change style halfway, so it is a list of parts.
    let word: { text: string; run: Run }[] = [];
    let gap: { text: string; run: Run } | null = null;
    const flush = () => {
      if (!word.length) return;
      const wide = word.some((part) => part.text.length > 300);
      const wordWidth = wide ? Infinity : word.reduce((sum, part) => sum + measure(part.text, part.run), 0);
      const gapWidth = gap && line.pieces.length ? measure(gap.text, gap.run) : 0;
      if (line.pieces.length && line.width + gapWidth + wordWidth > room && (wordWidth <= room || line.width > room * 0.6)) finish();
      else if (gapWidth) put(gap!.text, gap!.run, gapWidth);
      gap = null;
      for (const part of word) {
        if (wordWidth <= room) put(part.text, part.run);
        else {
          let rest = part.text;
          while (rest) {
            const end = this.fit(rest, room - line.width, line.pieces.length > 0, (t) => measure(t, part.run));
            if (end) put(rest.slice(0, end), part.run);
            rest = rest.slice(end);
            if (rest) finish();
          }
        }
      }
      word = [];
    };

    for (const item of Array.isArray(text) ? text : [text]) {
      const run: Run = typeof item === "string" ? { text: item } : item;
      if (run.dot) {
        word.push({ text: "", run });
        continue;
      }
      for (const [token] of this.printable(run.text).matchAll(/\n| +|[^ \n]+/g)) {
        if (token === "\n") {
          flush();
          gap = null;
          finish();
        } else if (token[0] === " ") {
          flush();
          gap = { text: token, run };
        } else word.push({ text: token.replace(/\u00a0/g, " "), run });
      }
    }
    flush();
    if (line.pieces.length || !out.length) finish();

    if (marker) {
      const run = typeof marker === "string" ? { text: marker } : (marker as Run);
      const shown = this.printable(run.text);
      out[0].marker = { run, text: shown, width: measure(shown, run) };
    }
    return out;
  }

  /** How many characters of an unbreakable string fit in `room`. At least one if the line is empty. */
  private fit(text: string, room: number, started: boolean, measure: (text: string) => number): number {
    let low = 0;
    let high = Math.min(text.length, 300);
    if (measure(text.slice(0, high)) <= room) return high;
    while (low < high - 1) {
      const middle = (low + high) >> 1;
      if (measure(text.slice(0, middle)) <= room) low = middle;
      else high = middle;
    }
    const nice = text.slice(0, low).search(/[/\-.,?&=_][^/\-.,?&=_]*$/) + 1;
    let end = nice > low * 0.6 ? nice : low;
    // Not between a letter and its accent, or inside a surrogate pair.
    while (end > 0 && /^[\p{M}\uDC00-\uDFFF]/u.test(text.slice(end))) end--;
    return end || (started ? 0 : 1);
  }

  private drawPiece(piece: Piece, x: number, baseline: number, size: number, tracking: number) {
    const { run, text, width } = piece;
    const { doc } = this;
    if (run.dot) {
      doc.circle(x + size * 0.36, baseline - size * 0.32, size * 0.36).fill(run.dot);
      return;
    }
    doc.font(face(run)).fontSize(size).fillColor(INK);
    doc.text(text, x, baseline, { lineBreak: false, baseline: "alphabetic", characterSpacing: tracking });
    if (run.link) doc.link(x, baseline - size * 0.8, width, size * 1.1, run.link);
    if (run.goTo) doc.goTo(x, baseline - size * 0.8, width, size * 1.1, run.goTo);
    if (run.link) doc.rect(x, baseline + size * 0.15, width, 0.5).fill(INK);
    if (run.strike) doc.rect(x, baseline - size * 0.26, width, 0.6).fill(INK);
  }

  private drawCell(cell: Cell, from: number, to: number, leading: number, size: number) {
    cell.lines.slice(from, to).forEach((line, i) => {
      const baseline = this.y + i * leading + leading / 2 + size * 0.33;
      const left = PAGE.left + cell.x + line.indent;
      let x = cell.align === "right" ? PAGE.left + cell.x - line.width : left;
      for (const bar of line.bars ?? []) this.doc.rect(PAGE.left + cell.x + bar, this.y + i * leading, 1.5, leading).fill(INK);
      if (line.marker) this.drawPiece(line.marker, left - line.marker.width - 6, baseline, line.size, line.tracking);
      for (const piece of line.pieces) {
        this.drawPiece(piece, x, baseline, line.size, line.tracking);
        x += piece.width;
      }
    });
  }

  /**
   * Cells side by side, sharing their lines' height and base. Continues on as many pages as it
   * needs, without leaving a single line behind. `repeat` draws a table's head again on each new page.
   */
  row(cells: Cell[], { size = BODY, leading = size * 1.43, repeat }: { size?: number; leading?: number; repeat?: () => void } = {}) {
    const total = Math.max(0, ...cells.map((cell) => cell.lines.length));
    let start: { page: number; baseline: number } | undefined;
    for (let from = 0; from < total; ) {
      const left = total - from;
      let count = Math.min(left, Math.floor((FLOOR - this.y) / leading + 0.001));
      if (left - count === 1 && count > 2) count--;
      if (count < Math.min(2, left) && this.y > PAGE.top) {
        this.newPage();
        repeat?.();
        continue;
      }
      count = Math.max(count, 1);
      start ??= { page: this.pageIndex, baseline: this.y + leading / 2 + size * 0.33 };
      for (const cell of cells) this.drawCell(cell, from, from + count, leading, size);
      this.y += count * leading;
      from += count;
    }
    return start ?? { page: this.pageIndex, baseline: this.y };
  }

  /** A paragraph in the main column. */
  text(text: Text, options: LineOptions & { x?: number; leading?: number } = {}) {
    const { x = MAIN, leading, ...rest } = options;
    return this.row([{ x, lines: this.lines(text, rest) }], { size: rest.size, leading });
  }

  /** A label in the side column with text beside it. */
  entry(label: Text, value: Text | Line[], { size = BODY, leading }: { size?: number; leading?: number } = {}) {
    const lines = Array.isArray(value) && value.length && typeof value[0] === "object" && "pieces" in value[0] ? (value as Line[]) : this.lines(value as Text, { size });
    return this.row([{ x: 0, lines: this.lines(label, { size: SMALL, width: ASIDE }) }, { x: MAIN, lines }], { size, leading });
  }

  // ---- headings, contents, bookmarks

  /** Text for the head of the pages that follow. */
  setPart(name: string) {
    this.part = name;
  }

  destination(name: string) {
    this.destinations.set(name, this.pageIndex);
    this.doc.addNamedDestination(name, "XYZ", 0, Math.max(0, this.y - 12), null as unknown as number);
  }

  bookmark(title: string, parent: PDFKit.PDFOutline = this.doc.outline): PDFKit.PDFOutline {
    return parent.addItem(clean(title), { expanded: false });
  }

  /** Remembers a place for the page number of a heading that hasn't been set yet. */
  numberLater(name: string, place: { page: number; baseline: number }) {
    this.marks.push({ name, ...place });
  }

  /** Fills in page numbers, then the head and foot of every page. */
  finish({ title, foot }: { title: string; foot: string }): Promise<Buffer> {
    const { doc } = this;
    const total = this.heads.length;
    const put = (text: string, x: number, baseline: number, right = false, bold = false) => {
      const run = { text, bold };
      const width = this.measure(text, run, SMALL, 0);
      this.drawPiece({ run, text, width }, right ? x - width : x, baseline, SMALL, 0);
    };
    for (const { name, page, baseline } of this.marks) {
      const target = this.destinations.get(name);
      if (target === undefined) continue;
      doc.switchToPage(page);
      put(String(target + 1), PAGE.left + WIDTH, baseline, true);
    }
    this.heads.forEach((head, i) => {
      doc.switchToPage(i);
      if (head) {
        const width = this.measure(head, { text: head, bold: true }, SMALL, 0);
        put(this.lines(title, { size: SMALL, width: WIDTH - width - 30 })[0].pieces.map((p) => p.text).join(""), PAGE.left, 46);
        put(head, PAGE.left + WIDTH, 46, true, true);
        doc.rect(PAGE.left, 54, WIDTH, 1.5).fill(INK);
      }
      put(foot, PAGE.left, PAGE.height - 40);
      put(`${i + 1} of ${total}`, PAGE.left + WIDTH, PAGE.height - 40, true);
    });
    doc.end();
    return this.done;
  }
}

/** Without control characters, half surrogates, and invisible characters that reorder or hide text. */
export function clean(text: string): string {
  return String(text)
    .normalize("NFC")
    .replace(/\r\n?|[\u2028\u2029\v\f\u0085]/g, "\n")
    .replace(/[\t\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\p{Cc}\p{Cs}\p{Cf}\p{Variation_Selector}]/gu, (c) => (c === "\n" ? c : ""));
}
