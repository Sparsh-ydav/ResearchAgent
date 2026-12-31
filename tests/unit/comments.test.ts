import { describe, expect, it } from "vitest";
import { countUnread, inReadingOrder } from "@/lib/comments";

describe("comments", () => {
  it("adds up unread comments", () => {
    const rows = [
      { project_id: "p", section_id: "s1", thread_id: "a", unread: 2 },
      { project_id: "p", section_id: "s1", thread_id: "b", unread: 1 },
      { project_id: "p", section_id: "s2", thread_id: "c", unread: 1 },
    ];
    expect(countUnread(rows, "project_id")).toEqual({ p: 4 });
    expect(countUnread(rows, "section_id")).toEqual({ s1: 3, s2: 1 });
    expect(countUnread([], "thread_id")).toEqual({});
  });

  it("sorts threads by their place in the text, with lost ones last", () => {
    const thread = (id: string, created_at: string) => ({ id, created_at });
    const threads = [thread("gone2", "2"), thread("late", "1"), thread("gone1", "1"), thread("early", "3")];
    const places = new Map([["late", 50], ["early", 5]]);
    expect(inReadingOrder(threads, places).map((t) => t.id)).toEqual(["early", "late", "gone1", "gone2"]);
  });
});
