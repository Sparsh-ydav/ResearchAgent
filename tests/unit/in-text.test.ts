import { describe, expect, it } from "vitest";
import { formatReferences, type CitedSource } from "@/lib/citations";
import { citationNumbers, citeInText, hasNarrative, segmentText, shortTitle } from "@/lib/in-text";
import { CITATION_STYLES, type CitationStyle } from "@/lib/validation";

const source = (authors: string, more: Partial<CitedSource> = {}): CitedSource => ({ kind: "pdf", title: "Soil microbes after drought", authors, year: 2021, link: null, ...more });
const one = source("Okafor, N.");
const two = source("Okafor, N., & Smith, J.");
const three = source("Okafor, N.; Smith, J.; Lee, C.");
const four = source("Okafor, N.; Smith, J.; Lee, C.; van der Walt, S. J.");
const undated = source("Okafor, N.", { year: null });
const page = source("", { title: "Field measurements" });
const article = source("", { kind: "doi", title: "Array programming with NumPy" });

const inside = (s: CitedSource, style: CitationStyle, pages = "", number = 1) => segmentText(citeInText(s, style, { pages, number }).parenthetical);
const inSentence = (s: CitedSource, style: CitationStyle, pages = "") => {
  const { narrative } = citeInText(s, style, { pages });
  return narrative && segmentText(narrative);
};

describe("citeInText", () => {
  it.each([
    ["apa", one, "(Okafor, 2021)"],
    ["apa", two, "(Okafor & Smith, 2021)"],
    ["apa", three, "(Okafor et al., 2021)"],
    ["apa", undated, "(Okafor, n.d.)"],
    ["apa", page, "(Field measurements, 2021)"],
    ["apa", article, "(“Array programming with NumPy,” 2021)"],
    ["mla", one, "(Okafor)"],
    ["mla", two, "(Okafor and Smith)"],
    ["mla", three, "(Okafor et al.)"],
    ["mla", undated, "(Okafor)"],
    ["mla", article, "(“Array programming with NumPy”)"],
    ["chicago", one, "(Okafor 2021)"],
    ["chicago", two, "(Okafor and Smith 2021)"],
    ["chicago", three, "(Okafor et al. 2021)"],
    ["chicago", undated, "(Okafor, n.d.)"],
    ["chicago", page, "(Field measurements 2021)"],
    ["harvard", two, "(Okafor and Smith, 2021)"],
    ["harvard", three, "(Okafor, Smith and Lee, 2021)"],
    ["harvard", four, "(Okafor et al., 2021)"],
    ["harvard", undated, "(Okafor, no date)"],
    ["harvard", article, "(‘Array programming with NumPy’, 2021)"],
    ["ieee", three, "[7]"],
    ["vancouver", three, "(7)"],
  ] as const)("%s: %#", (style, s, expected) => {
    expect(inside(s, style, "", 7)).toBe(expected);
  });

  it("names the authors in the sentence where the style does", () => {
    expect(inSentence(two, "apa")).toBe("Okafor and Smith (2021)");
    expect(inSentence(two, "chicago", "12")).toBe("Okafor and Smith (2021, 12)");
    expect(inSentence(three, "harvard")).toBe("Okafor, Smith and Lee (2021)");
    expect(inSentence(undated, "apa", "3")).toBe("Okafor (n.d., p. 3)");
    expect(inSentence(article, "apa")).toBe("“Array programming with NumPy” (2021)");
    for (const style of CITATION_STYLES) expect(citeInText(two, style).narrative !== null).toBe(hasNarrative(style));
  });

  it.each([
    ["apa", "12", "(Okafor, 2021, p. 12)"],
    ["apa", "p. 12", "(Okafor, 2021, p. 12)"],
    ["apa", "p12", "(Okafor, 2021, p. 12)"],
    ["apa", " pp. 12 - 14 ", "(Okafor, 2021, pp. 12–14)"],
    ["apa", "12, 15", "(Okafor, 2021, pp. 12, 15)"],
    ["apa", "xii", "(Okafor, 2021, p. xii)"],
    ["apa", "ch. 3", "(Okafor, 2021, ch. 3)"],
    ["apa", "para. 4", "(Okafor, 2021, para. 4)"],
    ["apa", "Preface", "(Okafor, 2021, Preface)"],
    ["apa", "  ", "(Okafor, 2021)"],
    ["mla", "12", "(Okafor 12)"],
    ["mla", "pp. 12-14", "(Okafor 12–14)"],
    ["mla", "ch. 3", "(Okafor, ch. 3)"],
    ["chicago", "pp. 12-14", "(Okafor 2021, 12–14)"],
    ["harvard", "12", "(Okafor, 2021, p. 12)"],
    ["ieee", "12", "[1, p. 12]"],
    ["vancouver", "12-14", "(1, pp. 12–14)"],
  ] as const)("%s with pages %j", (style, pages, expected) => {
    expect(inside(one, style, pages)).toBe(expected);
  });

  it("sets the title of a whole work in italics, and no other", () => {
    expect(citeInText(page, "apa").parenthetical).toEqual([{ text: "(" }, { text: "Field measurements", italic: true }, { text: ", 2021)" }]);
    expect(citeInText(page, "mla").parenthetical).toEqual([{ text: "(" }, { text: "Field measurements", italic: true }, { text: ")" }]);
    expect(citeInText(article, "apa").parenthetical).toHaveLength(1);
    expect(citeInText(one, "apa").parenthetical).toHaveLength(1);
  });

  it.each([
    ["O’Neil, J.-P. and Müller-Lüdenscheidt, K.", "(O’Neil & Müller-Lüdenscheidt, 2021)"],
    ["Harris, C. R., Millman, K. J., & van der Walt, S. J.", "(Harris et al., 2021)"],
    ["van der Walt, S. J.", "(van der Walt, 2021)"],
    ["Smith JK, Lee C", "(Smith & Lee, 2021)"],
    ["Smith, J., & Smith, K.", "(Smith & Smith, 2021)"],
    ["Okafor, N.; World Health Organization", "(Okafor & World Health Organization, 2021)"],
    ["Smith, J., et al.", "(Smith et al., 2021)"],
    ["Smith, J., Lee, C., et al", "(Smith et al., 2021)"],
    ["Jane Smith et al.", "(Jane Smith et al., 2021)"],
    // Nobody can tell which part is the family name, so these stay as typed.
    ["Jane Smith", "(Jane Smith, 2021)"],
    ["World   Health\nOrganization", "(World Health Organization, 2021)"],
    ["Food and Agriculture Organization", "(Food and Agriculture Organization, 2021)"],
    ["Google, Inc.", "(Google, Inc., 2021)"],
    ["李明", "(李明, 2021)"],
  ])("reads %j", (authors, expected) => {
    expect(inside(source(authors), "apa")).toBe(expected);
  });

  it("says when authors are printed as typed", () => {
    expect(citeInText(source("Jane Smith"), "apa").asTyped).toBe(true);
    for (const s of [one, page, source("Smith, J., et al.")]) expect(citeInText(s, "apa").asTyped).toBe(false);
  });

  it("leaves no stray marks around a title with marks of its own", () => {
    expect(inside(source("", { kind: "doi", title: "What is soil?" }), "apa")).toBe("(“What is soil?”, 2021)");
    expect(inside(source("", { kind: "doi", title: "The drought" }), "mla", "4")).toBe("(“drought” 4)");
    expect(inside(source(" ; ", { title: "Soil." }), "apa")).not.toContain("undefined");
  });
});

describe("shortTitle", () => {
  it.each([
    ["Soil microbes after drought", "Soil microbes after drought"],
    ["Soil microbes: a review of forty years of field experiments", "Soil microbes"],
    ["The effect of repeated summer drought on soil", "The effect of repeated"],
    ["Measuring the health of the soil in Europe", "Measuring the health"],
    ["  Spaced   out. ", "Spaced out"],
    ["...", "..."],
  ])("%j", (title, expected) => {
    expect(shortTitle(title)).toBe(expected);
  });
  it("cuts a long title without spaces between characters", () => {
    expect(Array.from(shortTitle("𠮷".repeat(200)))).toHaveLength(60);
  });
});

describe("citationNumbers", () => {
  const listed = (id: string, status: "approved" | "pending" | "questioned", withdrawn_at: string | null = null) => ({ ...one, id, status, withdrawn_at });
  const all = [listed("a", "approved"), listed("b", "pending"), listed("c", "approved", "2026-01-01"), listed("d", "approved"), listed("e", "questioned")];

  it("agrees with the reference list", () => {
    const numbers = citationNumbers(all);
    for (const style of ["ieee", "vancouver"] as const) {
      const list = formatReferences(all.filter((s) => s.status === "approved" && !s.withdrawn_at), style);
      expect(list).toHaveLength(2);
      for (const { source: s, label } of list) expect(label).toContain(String(numbers.get(s.id)));
    }
  });

  it("gives a source that isn't approved the number it will have", () => {
    const numbers = citationNumbers(all);
    expect(Object.fromEntries(numbers)).toEqual({ a: 1, b: 2, d: 2, e: 3 });
    const approved = all.map((s) => (s.id === "b" ? { ...s, status: "approved" as const } : s));
    expect(citationNumbers(approved).get("b")).toBe(numbers.get("b"));
  });
});
