import { isNumbered, parseAuthors, type CitedSource, type Segment } from "@/lib/citations";
import type { CitationStyleEnum, SourceStatus } from "@/lib/database.types";

/**
 * Citations as they stand in the text, to match the reference list in citations.ts. As there,
 * nothing is guessed: names are shortened to the family name only when it is plain which part that is.
 */
export type InText = {
  /** "(Okafor & Smith, 2021)", or "[1]" in a numbered style. */
  parenthetical: Segment[];
  /** "Okafor and Smith (2021)", for use in a sentence. Null where the style has no such form. */
  narrative: Segment[] | null;
  /** The authors are printed as typed, because the order of the names is unclear. */
  asTyped: boolean;
};

/** MLA and the numbered styles have one form only. */
export const hasNarrative = (style: CitationStyleEnum) => style === "apa" || style === "chicago" || style === "harvard";

const PAGE = "(?:[a-z]?\\d+[a-z]?|[ivxlcdm]+)";
const PAGES = new RegExp(`^${PAGE}(?: ?[-–] ?${PAGE})?(?:(?:, ?| ?& ?| and )${PAGE}(?: ?[-–] ?${PAGE})?)*$`, "i");

/** What was typed as pages. "12-14" and "pp. 12–14" are the same; "ch. 3" stays as it is. */
function readPages(raw: string): { text: string; label: string } | null {
  const text = raw.replace(/\s+/g, " ").trim();
  const bare = text.replace(/^(?:pages?|pp?\.?) ?(?=[a-z]?\d|[ivxlcdm]+\b)/i, "");
  if (!bare) return null;
  if (!PAGES.test(bare)) return { text, label: "" };
  return { text: bare.replace(/ ?[-–] ?/g, "–"), label: /[-–,&]| and /.test(bare) ? "pp. " : "p. " };
}

function names(raw: string, style: CitationStyleEnum, narrative: boolean): { text: string; asTyped: boolean } {
  const typed = raw.replace(/\s+/g, " ").trim();
  const more = /[,;]? et al\.?$/i;
  const listed = more.test(typed);
  const authors = parseAuthors(typed.replace(more, ""));
  if (!authors?.length) return { text: listed ? typed.replace(more, " et al.") : typed, asTyped: Boolean(typed) };

  const families = authors.map((a) => ("literal" in a ? a.literal : a.family));
  const most = style === "harvard" ? 3 : 2;
  if (listed || families.length > most) return { text: `${families[0]} et al.`, asTyped: false };
  const and = style === "apa" && !narrative ? "&" : "and";
  const text = families.length < 2 ? families[0] : `${families.slice(0, -1).join(", ")} ${and} ${families.at(-1)}`;
  return { text, asTyped: false };
}

const SMALL_WORDS = /^(?:an?|the|of|and|or|in|on|at|to|for|from|by|with|as|is|are)$/i;

/** The first words of a title, enough to find it in the reference list. */
export function shortTitle(title: string): string {
  const whole = title.replace(/\s+/g, " ").trim();
  const main = whole.split(/: | [–—] /)[0];
  const words = main.split(" ");
  if (words.length > 5) {
    words.length = 4;
    while (words.length > 1 && SMALL_WORDS.test(words.at(-1)!)) words.pop();
  }
  const short = words.join(" ");
  const letters = Array.from(short); // some languages write without spaces
  return (letters.length > 60 ? letters.slice(0, 60).join("") : short).replace(/[\s.,;:]+$/, "") || whole;
}

type Punctuation = "," | "";

/** A title in place of missing authors, set the way the reference list sets it. */
function titleParts(source: CitedSource, style: CitationStyleEnum, then: Punctuation): Segment[] {
  let title = shortTitle(source.title);
  if (style === "mla") title = title.replace(/^(?:the|an?) (?=\S)/i, "");
  if (source.kind !== "doi") return [{ text: title, italic: true }, { text: then }];
  if (style === "harvard") return [{ text: `‘${title}’${then}` }];
  return [{ text: /[?!]$/.test(title) ? `“${title}”${then}` : `“${title}${then}”` }];
}

/** Neighbouring parts of the same kind become one. */
function join(parts: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const { text, italic } of parts) {
    if (!text) continue;
    const last = out.at(-1);
    if (last && Boolean(last.italic) === Boolean(italic)) last.text += text;
    else out.push(italic ? { text, italic } : { text });
  }
  return out;
}

/** `number` is the source's place in the reference list, for the numbered styles. See citationNumbers(). */
export function citeInText(source: CitedSource, style: CitationStyleEnum, { pages = "", number = 1 }: { pages?: string; number?: number } = {}): InText {
  const at = readPages(pages);

  if (isNumbered(style)) {
    const inside = `${number}${at ? `, ${at.label}${at.text}` : ""}`;
    return { parenthetical: [{ text: style === "ieee" ? `[${inside}]` : `(${inside})` }], narrative: null, asTyped: false };
  }

  const who = (narrative: boolean, then: Punctuation): Segment[] => {
    const { text } = names(source.authors, style, narrative);
    return text ? [{ text: text + then }] : titleParts(source, style, then);
  };
  const { asTyped } = names(source.authors, style, false);

  if (style === "mla") {
    // Page numbers follow the name directly, anything else after a comma.
    const then = at && !at.label ? "," : "";
    return { parenthetical: join([{ text: "(" }, ...who(false, then), { text: `${at ? ` ${at.text}` : ""})` }]), narrative: null, asTyped };
  }

  const date = source.year ? String(source.year) : style === "harvard" ? "no date" : "n.d.";
  const place = at ? `, ${style === "chicago" ? "" : at.label}${at.text}` : "";
  const comma = style === "chicago" && source.year ? "" : ",";
  return {
    parenthetical: join([{ text: "(" }, ...who(false, comma), { text: ` ${date}${place})` }]),
    narrative: join([...who(true, ""), { text: ` (${date}${place})` }]),
    asTyped,
  };
}

export const segmentText = (segments: Segment[]) => segments.map((s) => s.text).join("");

type Listed = { id: string; status: SourceStatus; withdrawn_at: string | null };

/**
 * Each source's number, given sources in the order they were added. Approved ones have their number
 * in the reference list, which holds no others. The rest go on from there, so that no two are alike;
 * their numbers are only right once they are approved.
 */
export function citationNumbers(sources: Listed[]): Map<string, number> {
  const current = sources.filter((s) => !s.withdrawn_at);
  const approved = current.filter((s) => s.status === "approved");
  const others = current.filter((s) => s.status !== "approved");
  return new Map([...approved, ...others].map(({ id }, i) => [id, i + 1]));
}
