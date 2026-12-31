import { describe, expect, it } from "vitest";
import { suggestionsWaiting, waitingSummary } from "@/lib/sections";
import type { Json } from "@/lib/database.types";
import { EMPTY_DOC, applySteps, parseDoc } from "@/lib/sync/schema";
import { parseProjectInput } from "@/lib/validation";
import { chainResult, dataFiles } from "@/lib/viva/package";
import { mismatches } from "@/lib/viva/verify";
import { emptyData } from "./viva-fixture";

const withStudent = emptyData;

const insert = (text: string, at: number): Json => ({ stepType: "replace", from: at, to: at, slice: { content: [{ type: "text", text }] } });

describe("checking a paper against its edits", () => {
  const steps = [insert("Honest", 1), insert(" words", 7), insert(" here", 13)];
  const at = (n: number) => applySteps(parseDoc(EMPTY_DOC), steps.slice(0, n)).toJSON() as Json;
  const log = async (after: number) => steps.slice(after).map((step, i) => ({ step, version: after + i + 1, client_id: "c" }));

  it("accepts texts that follow from the edits, at any point", async () => {
    expect(await mismatches(log, [3, 0, 2].map((n) => ({ label: `v${n}`, step: n, content: at(n) })))).toEqual([]);
  });
  it("names the ones that don't", async () => {
    const other = applySteps(parseDoc(EMPTY_DOC), [insert("A different essay", 1)]).toJSON();
    expect(await mismatches(log, [{ label: "good", step: 2, content: at(2) }, { label: "swapped", step: 3, content: other }])).toEqual(["swapped"]);
  });
  it("names texts that claim more edits than there are, or edits that can't be read", async () => {
    expect(await mismatches(log, [{ label: "future", step: 9, content: at(3) }])).toEqual(["future"]);
    const broken = async (after: number) => (after ? [] : [{ step: { stepType: "nonsense" }, version: 1, client_id: "c" }]);
    expect(await mismatches(broken, [{ label: "unreadable", step: 1, content: at(1) }])).toEqual(["unreadable"]);
  });
  it("doesn't call a text wrong when the edits couldn't be fetched", async () => {
    await expect(mismatches(() => Promise.reject(new Error("offline")), [{ label: "x", step: 1, content: at(1) }])).rejects.toThrow("offline");
  });
  it("is reported in the package", () => {
    const data = withStudent({ text_problems: ["Methods, version 2"] });
    expect(chainResult(data).text_problems).toEqual(["Methods, version 2"]);
    expect(dataFiles(data)["README.txt"]).toContain("1 text doesn’t match the recorded edits.");
    expect(dataFiles(withStudent())["README.txt"]).toContain("Every text matches its recorded edits.");
  });
});

it("lets settings be saved after the deadline, as long as the deadline isn't touched", () => {
  const form = (deadline: string) => new Map(Object.entries({ title: "T", deadline }));
  const today = new Date("2026-12-31T00:00:00Z");
  expect(parseProjectInput(form("2026-01-01"), today, "2026-01-01").ok).toBe(true);
  expect(parseProjectInput(form("2026-01-02"), today, "2026-01-01").ok).toBe(false);
  expect(parseProjectInput(form("2026-01-01"), today).ok).toBe(false);
});

it("says what is waiting for a professor", () => {
  const rows = [
    { project_id: "p", section_id: "a", kind: "suggestion" as const, waiting: 2 },
    { project_id: "p", section_id: "b", kind: "section" as const, waiting: 1 },
    { project_id: "p", section_id: null, kind: "source" as const, waiting: 1 },
    { project_id: "q", section_id: "c", kind: "suggestion" as const, waiting: 5 },
  ];
  expect(waitingSummary(rows, "p")).toBe("1 section to approve, 2 suggestions waiting, 1 source waiting");
  expect(waitingSummary(rows, "none")).toBe("");
  expect(suggestionsWaiting(rows)).toEqual({ a: 2, c: 5 });
});
