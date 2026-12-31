import type { CitationStyleEnum, SourceKind } from "@/lib/database.types";
import { safeHref } from "@/lib/sources";

/**
 * Reference lists from what the project stores about a source: title, authors, year, link and kind.
 * Journal, publisher, pages and access dates aren't stored, so entries leave them out. Nothing is
 * guessed: authors are only rearranged when the text says plainly which part is the family name.
 */
export type CitedSource = { title: string; authors: string; year: number | null; link: string | null; kind: SourceKind };
export type Segment = { text: string; italic?: boolean; link?: string };
export type Reference<T extends CitedSource = CitedSource> = { source: T; label: string; segments: Segment[] };

/** What each style calls its list. */
export const REFERENCE_TITLES: Record<CitationStyleEnum, string> = {
  apa: "References",
  mla: "Works Cited",
  chicago: "References",
  harvard: "Reference list",
  ieee: "References",
  vancouver: "References",
};

export function isNumbered(style: CitationStyleEnum): boolean {
  return style === "ieee" || style === "vancouver";
}

// ---------------------------------------------------------------------------
// Authors
// ---------------------------------------------------------------------------

/** A person whose family name is known, or a name to print as typed (an organisation, or unclear). */
export type Author = { family: string; given: string } | { literal: string };

const FAMILY = "\\p{L}[\\p{L}\\p{M}'’ -]*";
const INITIALS = "\\p{Lu}\\p{M}*\\.?(?:[ -]?\\p{Lu}\\p{M}*\\.?){0,3}"; // J. | J. K. | J.-P. | JK
const FAMILY_INITIALS = new RegExp(`^(${FAMILY}), ?(${INITIALS})$`, "u");
const LIST_ITEM = new RegExp(`(${FAMILY}), ?(${INITIALS})(?=$|,|;| and | & )`, "uy");
const BETWEEN = /(?:\s*[,;]\s*(?:(?:and|&)\s+)?|\s+(?:and|&)\s+)/y;
const PUBMED = /^(\p{Lu}[\p{L}\p{M}'’-]+) (\p{Lu}{1,3})$/u; // Smith JK
const GIVEN = /^\p{Lu}[\p{L}\p{M}.'’-]*(?: \p{Lu}[\p{L}\p{M}.'’-]*){0,2}$/u;
const NOT_GIVEN = /^(?:inc|ltd|llc|llp|plc|co|corp|gmbh|jr|sr|ii|iii|iv|uk|us|usa|eu|un)\.?$/i;
const ORGANISATION = /\b(?:universit|institut|department|faculty|school|college|ministry|agency|organi[sz]ation|association|society|council|committee|group|team)/i;
/** Whether "family, given" is surely a person. Capitals such as "LEE, ANN" could be initials or a name. */
const isPerson = (family: string, given: string) =>
  !NOT_GIVEN.test(given) && !ORGANISATION.test(`${family} ${given}`) && !(/^[\p{Lu} '’-]{2,}$/u.test(family) && /^\p{Lu}{2,}$/u.test(given));

/**
 * Reads the free-text authors field. Returns null when the order of names is unclear, such as in
 * "Jane Smith" or "World Health Organization": the text is then printed as it was typed.
 */
export function parseAuthors(raw: string): Author[] | null {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text || /\bet al\b/i.test(text)) return null;

  // "Okafor, N.; World Health Organization; Smith, Jane": the semicolons say where each name ends.
  if (text.includes(";")) {
    return text
      .split(";")
      .map((part) => part.trim().replace(/^(?:and|&) /, ""))
      .filter(Boolean)
      .map((part): Author => {
        const comma = part.indexOf(",");
        const family = part.slice(0, comma).trim();
        const given = part.slice(comma + 1).trim();
        return comma > 0 && GIVEN.test(given) && isPerson(family, given) ? { family, given } : { literal: part };
      });
  }

  // "Okafor, N., Smith, J. K., & Lee, C."
  const people: Author[] = [];
  for (let at = 0; ; ) {
    LIST_ITEM.lastIndex = at;
    const item = LIST_ITEM.exec(text);
    if (!item) break;
    const name = FAMILY_INITIALS.exec(item[0]);
    if (!name || !isPerson(name[1], name[2])) break;
    people.push({ family: name[1].trim(), given: name[2] });
    at = LIST_ITEM.lastIndex;
    if (at === text.length) return people;
    BETWEEN.lastIndex = at;
    if (!BETWEEN.exec(text)) break;
    at = BETWEEN.lastIndex;
  }

  // "Smith JK, Lee C": only as a list, because one such name could be anything.
  const parts = text.split(/, ?/).map((part) => PUBMED.exec(part));
  if (parts.length > 1 && parts.every((part) => part && !NOT_GIVEN.test(part[2]))) {
    return parts.map((part) => ({ family: part![1], given: part![2] }));
  }
  return null;
}

/** "Jean-Pierre K." gives [["J", "P"], ["K"]]: the letters of each name, hyphenated ones together. */
function letters(given: string): string[][] {
  const words = /^\p{Lu}{2,4}$/u.test(given) ? [...given] : given.replace(/\./g, ". ").replace(/ +-/g, "-").split(" ");
  return words
    .map((word) => word.split("-").flatMap((part) => part.match(/\p{L}\p{M}*/u)?.[0].toUpperCase() ?? []))
    .filter((word) => word.length);
}
const dotted = (given: string) => letters(given).map((word) => word.map((l) => `${l}.`).join("-")).join(" ");
const plain = (given: string) => letters(given).flat().join("");

function joinNames(names: string[], and: string, commaBeforeLast: boolean): string {
  if (names.length < 3) return names.join(names.length === 2 && commaBeforeLast && and === "&" ? ", & " : ` ${and} `);
  return `${names.slice(0, -1).join(", ")}${commaBeforeLast ? "," : ""} ${and} ${names.at(-1)}`;
}

function formatAuthors(raw: string, style: CitationStyleEnum): string {
  const authors = parseAuthors(raw);
  if (!authors?.length) return raw.replace(/\s+/g, " ").trim();
  const each = (person: (family: string, given: string) => string) =>
    authors.map((a) => ("literal" in a ? a.literal : person(a.family, a.given)));
  const inverted = each((family, given) => `${family}, ${dotted(given)}`);

  switch (style) {
    case "apa":
      return authors.length > 20
        ? `${inverted.slice(0, 19).join(", ")}, … ${inverted.at(-1)}`
        : joinNames(inverted, "&", true);
    case "harvard":
      return joinNames(inverted, "and", false);
    case "ieee": {
      const names = each((family, given) => `${dotted(given)} ${family}`);
      return names.length > 6 ? `${names[0]} et al.` : joinNames(names, "and", true);
    }
    case "vancouver": {
      const names = each((family, given) => `${family} ${plain(given)}`);
      return names.length > 6 ? `${names.slice(0, 6).join(", ")}, et al.` : names.join(", ");
    }
    // Both give names in full, the first one family name first.
    case "mla":
    case "chicago": {
      const spaced = (given: string) => (letters(given).length && /^[\p{Lu}\p{M}. -]+$/u.test(given) ? dotted(given) : given);
      const first = each((family, given) => `${family}, ${spaced(given)}`)[0];
      const rest = each((family, given) => `${spaced(given)} ${family}`).slice(1);
      if (!rest.length) return first;
      if (style === "mla") return rest.length > 1 ? `${first}, et al.` : `${first}, and ${rest[0]}`;
      const shown = rest.length > 5 ? [...rest.slice(0, 2), "et al."] : [...rest.slice(0, -1), `and ${rest.at(-1)}`];
      return [first, ...shown].join(", ");
    }
  }
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

/** Ends a part with a full stop, unless it already ends with a mark of its own. */
function stop(text: string): string {
  return /[.?!…]["”’)]*$/.test(text) ? text : `${text}.`;
}

function linkSegment(link: string, text = link): Segment {
  const href = safeHref(link);
  return href ? { text, link: href } : { text };
}

function doiOf(link: string): string {
  const doi = link.replace(/^https:\/\/doi\.org\//, "");
  try {
    return decodeURIComponent(doi);
  } catch {
    return doi;
  }
}

export function formatReference(source: CitedSource, style: CitationStyleEnum): Segment[] {
  const title = source.title.replace(/\s+/g, " ").trim();
  const authors = formatAuthors(source.authors, style);
  const { year, kind } = source;
  const link = source.link ? linkSegment(source.link) : null;
  // A DOI names one part of a larger work, most often an article, whose title isn't set in italics.
  const article = kind === "doi";
  const out: Segment[] = [];
  const add = (text: string, extra?: Omit<Segment, "text">) => out.push({ text, ...extra });
  const addLink = (before: string, after = "") => {
    if (!link) return;
    add(before);
    out.push(link);
    if (after) add(after);
  };

  switch (style) {
    case "apa": {
      const date = `(${year ?? "n.d."}).`;
      if (authors) add(`${stop(authors)} ${date} `);
      add(stop(title), { italic: !article });
      if (!authors) add(` ${date}`);
      addLink(" ");
      break;
    }
    case "harvard": {
      const date = `(${year ?? "no date"})`;
      if (authors) add(`${authors} ${date} `);
      const name = article ? `‘${title}’` : title;
      add(authors ? stop(name) : name, { italic: !article });
      if (!authors) add(` ${date}.`);
      addLink(" Available at: ", ".");
      break;
    }
    case "mla":
      if (authors) add(`${stop(authors)} `);
      add(article ? `“${stop(title)}”` : stop(title), { italic: !article });
      if (year && link) addLink(` ${year}, `, ".");
      else if (year) add(` ${year}.`);
      else addLink(" ", ".");
      break;
    case "chicago": {
      const date = `${year ?? "n.d."}${year ? "." : ""}`;
      if (authors) add(`${stop(authors)} ${date} `);
      add(article ? `“${stop(title)}”` : stop(title), { italic: !article });
      if (!authors) add(` ${date}`);
      addLink(" ", ".");
      break;
    }
    case "ieee": {
      if (authors) add(`${authors}, `);
      const date = year ? ` ${year}.` : "";
      const end = date ? "," : ".";
      if (article) add(/[?!]$/.test(title) ? `“${title}”` : `“${title}${end}”`);
      else {
        add(title, { italic: true });
        if (date || !/[.?!]$/.test(title)) add(end);
      }
      add(date);
      if (article && source.link) {
        add(" doi: ");
        out.push(linkSegment(source.link, doiOf(source.link)));
        add(".");
      } else addLink(" [Online]. Available: ");
      break;
    }
    case "vancouver":
      if (authors) add(`${stop(authors)} `);
      add(link && !article ? `${title} [Internet]. ` : `${stop(title)} `);
      add(year ? `${year}.` : "[date unknown].");
      if (article && source.link) {
        add(" doi:");
        out.push(linkSegment(source.link, doiOf(source.link)));
      } else addLink(" Available from: ");
      break;
  }
  return out.filter((segment) => segment.text).map(({ text, italic, link: href }) => ({ text, ...(italic && { italic }), ...(href && { link: href }) }));
}

/**
 * The whole list. Author-date styles sort by author, or by title where there is none. IEEE and
 * Vancouver number sources by first mention, which isn't stored, so they keep the order given.
 */
export function formatReferences<T extends CitedSource>(sources: T[], style: CitationStyleEnum): Reference<T>[] {
  const entry = (source: T, label = ""): Reference<T> => ({ source, label, segments: formatReference(source, style) });
  if (isNumbered(style)) return sources.map((s, i) => entry(s, style === "ieee" ? `[${i + 1}]` : `${i + 1}.`));

  const compare = new Intl.Collator("en", { sensitivity: "base" }).compare;
  const byTitle = (s: T) => s.title.replace(/^(?:the|an?) /i, "").replace(/^[^\p{L}\p{N}]+/u, "");
  const key = (s: T) => formatAuthors(s.authors, style) || byTitle(s);
  return [...sources]
    .sort((a, b) => compare(key(a), key(b)) || (a.year ?? 9999) - (b.year ?? 9999) || compare(byTitle(a), byTitle(b)))
    .map((s) => entry(s));
}
