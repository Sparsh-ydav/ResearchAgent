import { describe, expect, it } from "vitest";
import {
  MAX_PDF_BYTES,
  normalizeDoi,
  normalizeUrl,
  parseReviewInput,
  parseSourceInput,
  pdfDisposition,
  pdfProblem,
  safeHref,
  trimText,
} from "@/lib/sources";

const form = (o: Record<string, string>) => new Map(Object.entries(o));
const TODAY = new Date("2026-12-30T12:00:00Z");
const errorsOf = (o: Record<string, string>) => {
  const r = parseSourceInput(form(o), TODAY);
  return r.ok ? {} : r.errors;
};

describe("trimText", () => {
  it("treats invisible characters as blank", () => {
    expect(trimText("\u200b\u00a0\t\n\ufeff")).toBe("");
    expect(trimText("\u00a0 Soil  study\u200b")).toBe("Soil  study");
    expect(trimText(null)).toBe("");
  });
});

describe("normalizeDoi", () => {
  it.each([
    "10.1038/s41586-020-2649-2",
    " doi:10.1038/s41586-020-2649-2 ",
    "DOI: 10.1038/s41586-020-2649-2.",
    "https://doi.org/10.1038/s41586-020-2649-2",
    "http://dx.doi.org/10.1038/s41586-020-2649-2",
    "doi.org/10.1038/s41586-020-2649-2",
    "doi: https://doi.org/10.1038/s41586-020-2649-2?utm=x#top",
  ])("accepts %s", (raw) => expect(normalizeDoi(raw)).toBe("https://doi.org/10.1038/s41586-020-2649-2"));

  it("encodes characters that would break the link, once", () => {
    const link = "https://doi.org/10.1002/(SICI)1097(1998)43:3%3C1::AID%23%3E3.0.CO;2-K";
    expect(normalizeDoi("10.1002/(SICI)1097(1998)43:3<1::AID#>3.0.CO;2-K")).toBe(link);
    expect(normalizeDoi(link)).toBe(link);
  });

  it.each(["", "10.1038", "10.1038/", "10.12/abc", "11.1038/abc", "10.1038/a b", "https://example.org/10.1038/abc", "https://doi.org/%zz", "https://doi.org.evil.test/10.1038/a"])(
    "rejects %j",
    (raw) => expect(normalizeDoi(raw)).toBeNull(),
  );
});

describe("normalizeUrl", () => {
  it.each([
    ["https://example.org/paper?id=1#p2", "https://example.org/paper?id=1#p2"],
    [" HTTP://Example.org ", "http://example.org/"],
    ["example.org/paper", "https://example.org/paper"],
  ])("accepts %s", (raw, link) => expect(normalizeUrl(raw)).toBe(link));

  it.each([
    "",
    "not a link",
    "paper",
    "javascript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,hi",
    "ftp://example.org/a",
    "https://doi.org@evil.test/",
    "https://",
    `https://example.org/${"a".repeat(2000)}`,
  ])("rejects %j", (raw) => expect(normalizeUrl(raw)).toBeNull());
});

describe("safeHref", () => {
  it("only links to http(s)", () => {
    expect(safeHref("https://example.org/a")).toBe("https://example.org/a");
    for (const link of [null, "", "javascript:alert(1)", " JaVaScRiPt:alert(1)", "/relative", "https://doi.org@evil.test/"]) {
      expect(safeHref(link)).toBeNull();
    }
  });
});

describe("parseSourceInput", () => {
  it("normalises a DOI source", () => {
    expect(parseSourceInput(form({ kind: "doi", title: " T\u200b", authors: " Harris, C. ", year: "2020", link: "doi:10.1038/x" }), TODAY)).toEqual({
      ok: true,
      value: { kind: "doi", title: "T", authors: "Harris, C.", year: 2020, link: "https://doi.org/10.1038/x" },
    });
  });

  it("needs no link, authors or year for a PDF", () => {
    expect(parseSourceInput(form({ kind: "pdf", title: "T" }), TODAY)).toEqual({
      ok: true,
      value: { kind: "pdf", title: "T", authors: "", year: null, link: null },
    });
  });

  it("reports an error for each field", () => {
    expect(Object.keys(errorsOf({ kind: "url", title: "\u200b", authors: "x".repeat(1001), year: "20", link: "nope" })).sort()).toEqual(
      ["authors", "link", "title", "year"],
    );
    expect(errorsOf({ kind: "book", title: "x".repeat(501) })).toMatchObject({ kind: expect.any(String), title: expect.any(String) });
  });

  it("allows next year but not later", () => {
    expect(errorsOf({ kind: "pdf", title: "T", year: "2027" })).toEqual({});
    expect(errorsOf({ kind: "pdf", title: "T", year: "2028" }).year).toMatch(/between 1000 and 2027/);
    expect(errorsOf({ kind: "pdf", title: "T", year: "0999" }).year).toBeDefined();
  });
});

describe("parseReviewInput", () => {
  it("needs a note only when questioning", () => {
    expect(parseReviewInput(form({ status: "approved" }))).toEqual({ ok: true, value: { status: "approved", note: "" } });
    expect(parseReviewInput(form({ status: "questioned", note: " \u200b" }))).toMatchObject({ ok: false, errors: { note: expect.any(String) } });
    expect(parseReviewInput(form({ status: "questioned", note: " Which edition? " }))).toMatchObject({ value: { note: "Which edition?" } });
  });
  it("rejects other statuses and long notes", () => {
    expect(parseReviewInput(form({ status: "pending" }))).toMatchObject({ errors: { status: expect.any(String) } });
    expect(parseReviewInput(form({ status: "approved", note: "x".repeat(2001) }))).toMatchObject({ errors: { note: expect.any(String) } });
  });
});

describe("pdfProblem", () => {
  it("accepts a PDF up to 20 MB", async () => {
    expect(await pdfProblem(new Blob(["%PDF-1.7\n", new Uint8Array(MAX_PDF_BYTES - 9)]))).toBeNull();
  });
  it("explains what is wrong", async () => {
    expect(await pdfProblem(null)).toMatch(/Choose/);
    expect(await pdfProblem(new Blob([]))).toMatch(/empty/);
    expect(await pdfProblem(new Blob(["%PDF-", new Uint8Array(MAX_PDF_BYTES)]))).toMatch(/20 MB/);
    expect(await pdfProblem(new Blob(["<html>"], { type: "application/pdf" }))).toMatch(/isn't a PDF/);
  });
});

describe("pdfDisposition", () => {
  it("keeps the header intact whatever the title holds", () => {
    expect(pdfDisposition('Soil "microbes"\r\nSet-Cookie: a=1')).toBe(
      `inline; filename="Soil microbes Set-Cookie a=1.pdf"; filename*=UTF-8''Soil%20microbes%20Set-Cookie%20a%3D1.pdf`,
    );
    expect(pdfDisposition("Étude (100%)")).toBe(`inline; filename="Etude (100_).pdf"; filename*=UTF-8''%C3%89tude%20%28100%25%29.pdf`);
    expect(pdfDisposition("../../etc")).toBe(`inline; filename="etc.pdf"; filename*=UTF-8''etc.pdf`);
    expect(pdfDisposition("???")).toContain('filename="source.pdf"');
  });
  it("survives long titles with emoji", () => {
    const header = pdfDisposition("\u{1F9EA}".repeat(300) + "\ud800");
    expect(header).toMatch(/^[\x20-\x7e]+$/);
  });
});
