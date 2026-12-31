import { describe, expect, it } from "vitest";
import { formatReference, formatReferences, parseAuthors, type CitedSource } from "@/lib/citations";
import { CITATION_STYLES } from "@/lib/validation";

const DOI = "https://doi.org/10.1038/s41586-020-2649-2";
const article: CitedSource = { kind: "doi", title: "Array programming with NumPy", authors: "Harris, C. R., Millman, K. J., & van der Walt, S. J.", year: 2020, link: DOI };
const page: CitedSource = { kind: "url", title: "Field measurements", authors: "World Health Organization", year: 2024, link: "https://example.org/data" };
const book: CitedSource = { kind: "pdf", title: "What is soil?", authors: "Smith, Jane; Lee, Chen Wei", year: 1999, link: null };
const bare: CitedSource = { kind: "url", title: "An untitled page", authors: "", year: null, link: "https://example.org/" };

const plain = (s: CitedSource, style: (typeof CITATION_STYLES)[number]) => formatReference(s, style).map((x) => x.text).join("");

describe("formatReference", () => {
  it.each([
    ["apa", article, `Harris, C. R., Millman, K. J., & van der Walt, S. J. (2020). Array programming with NumPy. ${DOI}`],
    ["apa", page, "World Health Organization. (2024). Field measurements. https://example.org/data"],
    ["apa", book, "Smith, J., & Lee, C. W. (1999). What is soil?"],
    ["apa", bare, "An untitled page. (n.d.). https://example.org/"],
    ["mla", article, `Harris, C. R., et al. “Array programming with NumPy.” 2020, ${DOI}.`],
    ["mla", page, "World Health Organization. Field measurements. 2024, https://example.org/data."],
    ["mla", book, "Smith, Jane, and Chen Wei Lee. What is soil? 1999."],
    ["mla", bare, "An untitled page. https://example.org/."],
    ["chicago", article, `Harris, C. R., K. J. Millman, and S. J. van der Walt. 2020. “Array programming with NumPy.” ${DOI}.`],
    ["chicago", page, "World Health Organization. 2024. Field measurements. https://example.org/data."],
    ["chicago", book, "Smith, Jane, and Chen Wei Lee. 1999. What is soil?"],
    ["chicago", bare, "An untitled page. n.d. https://example.org/."],
    ["harvard", article, `Harris, C. R., Millman, K. J. and van der Walt, S. J. (2020) ‘Array programming with NumPy’. Available at: ${DOI}.`],
    ["harvard", page, "World Health Organization (2024) Field measurements. Available at: https://example.org/data."],
    ["harvard", book, "Smith, J. and Lee, C. W. (1999) What is soil?"],
    ["harvard", bare, "An untitled page (no date). Available at: https://example.org/."],
    ["ieee", article, "C. R. Harris, K. J. Millman, and S. J. van der Walt, “Array programming with NumPy,” 2020. doi: 10.1038/s41586-020-2649-2."],
    ["ieee", page, "World Health Organization, Field measurements, 2024. [Online]. Available: https://example.org/data"],
    ["ieee", book, "J. Smith and C. W. Lee, What is soil?, 1999."],
    ["ieee", bare, "An untitled page. [Online]. Available: https://example.org/"],
    ["vancouver", article, "Harris CR, Millman KJ, van der Walt SJ. Array programming with NumPy. 2020. doi:10.1038/s41586-020-2649-2"],
    ["vancouver", page, "World Health Organization. Field measurements [Internet]. 2024. Available from: https://example.org/data"],
    ["vancouver", book, "Smith J, Lee CW. What is soil? 1999."],
    ["vancouver", bare, "An untitled page [Internet]. [date unknown]. Available from: https://example.org/"],
  ] as const)("%s: %#", (style, source, expected) => {
    expect(plain(source, style)).toBe(expected);
  });

  it("sets the title of a whole work in italics, and links addresses", () => {
    expect(formatReference(page, "apa")).toContainEqual({ text: "Field measurements.", italic: true });
    expect(formatReference(article, "apa").some((s) => s.italic)).toBe(false);
    expect(formatReference(article, "ieee")).toContainEqual({ text: "10.1038/s41586-020-2649-2", link: DOI });
  });

  it("never links an address that isn't safe, and shows it as text", () => {
    const link = "https://user:pw@example.org/";
    for (const style of CITATION_STYLES) {
      const segments = formatReference({ ...page, link }, style);
      expect(segments.some((s) => s.link)).toBe(false);
      expect(segments.map((s) => s.text).join("")).toContain(link);
    }
  });

  it("shortens long lists of authors as each style asks", () => {
    const authors = (n: number) => Array.from({ length: n }, (_, i) => `Name${String.fromCharCode(97 + i)}, A.`).join("; ");
    expect(plain({ ...article, authors: authors(21) }, "apa")).toMatch(/Names, A\., … Nameu, A\. \(2020\)/);
    expect(plain({ ...article, authors: authors(20) }, "apa")).toMatch(/Names, A\., & Namet, A\. \(2020\)/);
    expect(plain({ ...article, authors: authors(7) }, "ieee")).toMatch(/^A\. Namea et al\., /);
    expect(plain({ ...article, authors: authors(7) }, "vancouver")).toMatch(/Namef A, et al\. Array/);
    expect(plain({ ...article, authors: authors(7) }, "chicago")).toMatch(/^Namea, A\., A\. Nameb, A\. Namec, et al\. 2020/);
  });
});

describe("parseAuthors", () => {
  it.each([
    "Jane Smith",
    "Jane Smith and John Doe",
    "Smith, Jones",
    "World Health Organization",
    "Food and Agriculture Organization",
    "Google, Inc.",
    "Cancer Research UK",
    "University of Oxford, D.",
    "Smith, J., et al.",
    "Smith, J., Jones",
    "李明",
    "",
  ])("leaves %j as it was typed", (raw) => {
    expect(parseAuthors(raw)).toBeNull();
    if (raw) for (const style of CITATION_STYLES) expect(plain({ ...article, authors: raw }, style)).toContain(raw);
  });

  it("reads names whose order is clear", () => {
    expect(parseAuthors("Okafor, N.")).toEqual([{ family: "Okafor", given: "N." }]);
    expect(parseAuthors("O’Neil, J.-P. and Müller-Lüdenscheidt, K.")).toEqual([
      { family: "O’Neil", given: "J.-P." },
      { family: "Müller-Lüdenscheidt", given: "K." },
    ]);
    expect(parseAuthors("Smith JK, Lee C")).toEqual([{ family: "Smith", given: "JK" }, { family: "Lee", given: "C" }]);
    expect(parseAuthors("Okafor, N.; World Health Organization")).toEqual([{ family: "Okafor", given: "N." }, { literal: "World Health Organization" }]);
    expect(parseAuthors("Google, Inc.; LEE, ANN")).toEqual([{ literal: "Google, Inc." }, { literal: "LEE, ANN" }]);
  });

  it("stays fast on hostile input", () => {
    const started = Date.now();
    for (const raw of ["a ".repeat(500), "A, ".repeat(333), "A, B., ".repeat(140), "A-".repeat(500), ";".repeat(1000)]) parseAuthors(raw);
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe("formatReferences", () => {
  const zeta = { ...page, title: "The alpha study", authors: "", year: 2001 };
  it("sorts author-date styles by author, or by title without its article", () => {
    expect(formatReferences([page, book, zeta, article], "apa").map((r) => r.source)).toEqual([zeta, article, book, page]);
  });
  it("numbers IEEE and Vancouver in the order given", () => {
    expect(formatReferences([page, article], "ieee").map((r) => [r.label, r.source])).toEqual([["[1]", page], ["[2]", article]]);
    expect(formatReferences([page, article], "vancouver").map((r) => r.label)).toEqual(["1.", "2."]);
  });
  it("doesn't change the list it is given", () => {
    const list = [page, article];
    formatReferences(list, "mla");
    expect(list).toEqual([page, article]);
  });
});
