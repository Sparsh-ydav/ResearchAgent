import { describe, expect, it } from "vitest";
import { count, dotScale, legendSteps, normalizeOrcid, normalizeWebsite, parseProfileInput, shortUrl, yearOf } from "@/lib/profile";

const form = (fields: Record<string, string>) => new Map(Object.entries({ name: "Alice Chen", ...fields }));

describe("ORCID iDs", () => {
  it("accepts an iD however it was copied", () => {
    for (const raw of ["0000-0002-1825-0097", "0000000218250097", " https://orcid.org/0000-0002-1825-0097/ ", "orcid.org/0000-0002-1825-0097", "0000–0002–1825–0097"]) {
      expect(normalizeOrcid(raw)).toBe("0000-0002-1825-0097");
    }
    expect(normalizeOrcid("0000-0002-1694-233x")).toBe("0000-0002-1694-233X");
  });
  it("refuses a wrong check digit, a wrong length and other text", () => {
    for (const raw of ["0000-0002-1825-0098", "0000-0002-1825-009X", "0000-0002-1825-009", "X000-0002-1825-0097", "https://example.org/0000-0002-1825-0097", ""]) {
      expect(normalizeOrcid(raw)).toBeNull();
    }
  });
  it("notices any single wrong digit", () => {
    const right = "0000000218250097";
    for (let i = 0; i < 16; i++) for (let d = 0; d < 10; d++) {
      if (right[i] !== String(d)) expect(normalizeOrcid(right.slice(0, i) + d + right.slice(i + 1))).toBeNull();
    }
  });
});

describe("websites", () => {
  it("adds https and leaves paths alone", () => {
    expect(normalizeWebsite("example.org")).toBe("https://example.org");
    expect(normalizeWebsite("http://example.org/~ada?x=1#top")).toBe("http://example.org/~ada?x=1#top");
    expect(shortUrl("https://www.example.org/ada/")).toBe("example.org/ada");
  });
  it("refuses anything a browser shouldn't open from a profile", () => {
    for (const raw of ["javascript:alert(1)", "javascript://example.org/%0aalert(1)", "ftp://example.org", "ada", "https://", "my site.org", "https://user:secret@example.org"]) {
      expect(normalizeWebsite(raw)).toBeNull();
    }
  });
});

describe("parseProfileInput", () => {
  it("tidies what was typed", () => {
    const parsed = parseProfileInput(form({ name: "  Alice   Chen ", bio: "One.\r\n\r\nTwo.", website: "example.org", orcid: "https://orcid.org/0000-0002-1825-0097" }));
    expect(parsed).toEqual({
      ok: true,
      value: { name: "Alice Chen", affiliation: "", field: "", bio: "One.\n\nTwo.", website: "https://example.org", orcid: "0000-0002-1825-0097" },
    });
  });
  it("reports every mistake at its own field", () => {
    const parsed = parseProfileInput(form({ name: " ", affiliation: "a".repeat(161), field: "f".repeat(161), bio: "b".repeat(1001), website: "nope", orcid: "1234" }));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(Object.keys(parsed.errors).sort()).toEqual(["affiliation", "bio", "field", "name", "orcid", "website"]);
  });
});

describe("yearOf", () => {
  const thursday = new Date("2026-12-31T23:59:00Z");
  it("ends today, begins on a Monday, and has every day once", () => {
    const { days, months } = yearOf([], thursday);
    expect(days[0]).toMatchObject({ day: "2025-12-29", week: 0, weekday: 0 });
    expect(days.at(-1)).toMatchObject({ day: "2026-12-31", week: 52, weekday: 3 });
    expect(new Set(days.map((d) => d.day)).size).toBe(52 * 7 + 4);
    expect(months.map((m) => m.label).join(" ")).toBe("Jan Feb Mar Apr May Jun Jul Aug Sept Oct Nov Dec");
  });
  it("places work and leaves out days before the first week", () => {
    const year = yearOf([{ day: "2025-12-28", n: 50 }, { day: "2026-03-02", n: 3 }, { day: "2026-12-31", n: 7 }], thursday);
    expect(year.active.map((d) => [d.day, d.week, d.weekday])).toEqual([["2026-03-02", 9, 0], ["2026-12-31", 52, 3]]);
    expect(year.total).toBe(10);
    expect(year.busiest?.day).toBe("2026-12-31");
  });
  it("covers a full last week and a leap day", () => {
    expect(yearOf([], new Date("2028-03-05T00:00:00Z")).days).toHaveLength(371);
    expect(yearOf([{ day: "2028-02-29", n: 1 }], new Date("2028-03-05T00:00:00Z")).total).toBe(1);
  });
});

it("chooses round sizes for the legend", () => {
  expect([0, 1, 10, 11, 21, 90, 101, 4000].map(dotScale)).toEqual([10, 10, 10, 15, 30, 100, 150, 4000]);
  expect(legendSteps(50)).toEqual([1, 10, 50]);
  expect(count(1, "reply", "replies")).toBe("1 reply");
  expect(count(1200, "edit")).toBe("1,200 edits");
});
