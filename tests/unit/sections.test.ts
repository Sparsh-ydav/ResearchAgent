import { describe, expect, it } from "vitest";
import { memberName, moveItem, normalizeLink, parseViewers, progressSummary, viewerNames } from "@/lib/sections";

const items = ["a", "b", "c"].map((id) => ({ id }));

describe("moveItem", () => {
  it("moves one place and reports the new position", () => {
    expect(moveItem(items, "b", -1)).toEqual({ items: [{ id: "b" }, { id: "a" }, { id: "c" }], position: 1 });
    expect(moveItem(items, "b", 1)).toEqual({ items: [{ id: "a" }, { id: "c" }, { id: "b" }], position: 3 });
  });
  it("does nothing at either end or for an unknown section", () => {
    expect(moveItem(items, "a", -1)).toBeNull();
    expect(moveItem(items, "c", 1)).toBeNull();
    expect(moveItem(items, "x", 1)).toBeNull();
  });
});

describe("progressSummary", () => {
  it("adds up statuses and words", () => {
    expect(
      progressSummary([
        { status: "approved", word_count: 1200 },
        { status: "ready_for_review", word_count: 34 },
        { status: "not_started", word_count: 0 },
      ]),
    ).toBe("1 of 3 approved, 1 ready for review, 1,234 words");
    expect(progressSummary([{ status: "drafting", word_count: 1 }])).toBe("0 of 1 approved, 1 word");
  });
});

describe("viewers", () => {
  const members = [{ user_id: "1", name: "Amina" }, { user_id: "2", name: "Ben" }];

  it("ignores malformed presence and repeats of the same person", () => {
    const one = { user_id: "1", section_id: "s" };
    expect(parseViewers({ k1: [one, one], k2: [{ user_id: 5, section_id: "s" }, null, "x"], k3: [one] })).toEqual([one]);
  });
  it("names people from the member list, the reader first", () => {
    const viewers = [
      { user_id: "1", section_id: "s" },
      { user_id: "2", section_id: "s" },
      { user_id: "3", section_id: "s" },
      { user_id: "1", section_id: "other" },
    ];
    expect(viewerNames(viewers, "s", members, "2")).toEqual(["You", "Amina", "A new member"]);
    expect(viewerNames(viewers, "empty", members, "2")).toEqual([]);
  });
  it("always has something to call a member", () => {
    expect(memberName({ display_name: "Amina", email: "a@b.c" })).toBe("Amina");
    expect(memberName({ display_name: "", email: "a@b.c" })).toBe("a@b.c");
    expect(memberName({ display_name: "", email: null })).toBe("Guest");
  });
});

describe("normalizeLink", () => {
  it.each([
    ["https://example.org/a?b=1", "https://example.org/a?b=1"],
    [" example.org ", "https://example.org"],
    ["localhost:3000/x", "https://localhost:3000/x"],
    ["mailto:a@example.org", "mailto:a@example.org"],
  ])("accepts %s", (raw, href) => expect(normalizeLink(raw)).toBe(href));
  it.each(["", "two words", "javascript:alert(1)", "data:text/html,x", "ftp://example.org", "https://"])("refuses %s", (raw) =>
    expect(normalizeLink(raw)).toBeNull(),
  );
});
