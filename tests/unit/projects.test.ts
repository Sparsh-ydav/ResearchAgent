import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACTIVITY_KINDS, CHART_DAYS, activityChart, byDay, kindOf } from "@/lib/activity";
import { applyView, nextStep, readView, sameTitle, timeLeft } from "@/lib/projects";
import { goalLabel } from "@/lib/sections";

describe("timeLeft", () => {
  const now = new Date("2026-12-31T23:30:00Z");
  it.each([
    ["2026-12-30", "Overdue by 1 day", true],
    ["2026-12-01", "Overdue by 30 days", true],
    ["2026-12-31", "Due today", false],
    ["2027-01-01", "Due tomorrow", false],
    ["2027-01-10", "10 days left", false],
    ["2027-05-18", "5 months left", false],
  ])("%s is %s", (deadline, label, overdue) => expect(timeLeft(deadline, now)).toEqual({ label, overdue }));
});

describe("sameTitle", () => {
  it("forgives capitals, spacing and curly quotes, nothing else", () => {
    expect(sameTitle("  soil  and it's “dust” ", "Soil and it’s \"dust\"")).toBe(true);
    expect(sameTitle("Soil", "Soils")).toBe(false);
    expect(sameTitle("", "Soil")).toBe(false);
  });
});

describe("nextStep", () => {
  const section = (id: string, status: "not_started" | "drafting" | "ready_for_review" | "approved", last_edited_at: string | null = null) => ({ id, title: id.toUpperCase(), status, last_edited_at });
  const project = (role: "professor" | "student", sections: ReturnType<typeof section>[], hasStudent = true) => ({ id: "p", role, sections, hasStudent });
  const waits = (kind: "source" | "suggestion", section_id: string | null, project_id = "p") => ({ project_id, section_id, kind, waiting: 1 });

  it("sends a student to the section edited last that isn't approved", () => {
    const sections = [section("a", "drafting", "2026-01-01"), section("b", "drafting", "2026-02-01"), section("c", "approved", "2026-03-01")];
    expect(nextStep(project("student", sections), [])).toEqual({ verb: "Continue writing", what: "B", href: "/projects/p/paper/b" });
    expect(nextStep(project("student", [section("a", "not_started"), section("b", "not_started")]), [])).toMatchObject({ verb: "Start writing", what: "A" });
    expect(nextStep(project("student", [section("a", "approved")]), []).href).toBe("/projects/p/read");
    expect(nextStep(project("student", []), []).href).toBe("/projects/p");
  });
  it("sends a professor to the first thing to review", () => {
    const sections = [section("a", "drafting"), section("b", "ready_for_review")];
    expect(nextStep(project("professor", sections), [waits("suggestion", "a")])).toMatchObject({ verb: "Review", what: "B" });
    expect(nextStep(project("professor", sections.slice(0, 1)), [waits("source", null), waits("suggestion", "a")])).toMatchObject({ what: "A" });
    expect(nextStep(project("professor", sections.slice(0, 1)), [waits("source", null)]).href).toBe("/projects/p/sources");
    expect(nextStep(project("professor", sections.slice(0, 1)), [waits("source", null, "other")]).verb).toBe("Read the paper");
    expect(nextStep(project("professor", [], false), []).verb).toBe("Invite your student");
  });
});

describe("the list of projects", () => {
  const item = (title: string, role: "professor" | "student", deadline: string | null, lastActivity: string, people: string[] = []) => ({ title, role, deadline, lastActivity, people });
  const items = [item("Soil", "professor", null, "2026-03", ["Alice Chen"]), item("Tides", "student", "2027-02-01", "2026-01"), item("Rain", "professor", "2026-01-01", "2026-02")];
  const titles = (params: Record<string, string>) => applyView(items, readView(params)).map((p) => p.title);

  it("reads its view from the address and ignores nonsense", () => {
    expect(readView({ q: [" a ", "b"], show: "everything", sort: "size" })).toEqual({ q: "a", show: "all", sort: "activity" });
  });
  it("sorts, filters and searches titles and people", () => {
    expect(titles({})).toEqual(["Soil", "Rain", "Tides"]);
    expect(titles({ sort: "deadline" })).toEqual(["Rain", "Tides", "Soil"]);
    expect(titles({ show: "writing" })).toEqual(["Tides"]);
    expect(titles({ q: "chen soil" })).toEqual(["Soil"]);
    expect(titles({ q: "chen rain" })).toEqual([]);
  });
});

describe("activity", () => {
  it("puts every event the database logs in one kind", () => {
    const dir = "supabase/migrations/";
    const sql = readdirSync(dir).map((f) => readFileSync(dir + f, "utf8")).join("\n");
    const logged = new Set([...sql.matchAll(/'((?:project|section|source|comment|suggestion|version|member|invite|viva)\.[a-z_]+)'/g)].map((m) => m[1]));
    const known = ACTIVITY_KINDS.flatMap((k) => k.events);
    expect([...logged].filter((e) => !known.includes(e))).toEqual([]);
    expect(new Set(known).size).toBe(known.length);
    expect(kindOf("something.new").kind).toBe("project");
  });
  it("groups by UTC day without changing the order", () => {
    const at = (created_at: string) => ({ created_at });
    expect(byDay([at("2026-02-02T00:10:00Z"), at("2026-02-02T01:00:00+02:00"), at("2026-02-01T10:00:00Z")]).map((d) => [d.day, d.entries.length])).toEqual([["2026-02-02", 1], ["2026-02-01", 2]]);
  });
  it("draws a dot for each entry, or for several when a day is busy", () => {
    const today = new Date("2026-06-30T12:00:00Z");
    const on = (day: string, n: number, event_type = "section.edited") => Array.from({ length: n }, () => ({ created_at: `${day}T09:00:00Z`, event_type }));
    const quiet = activityChart([...on("2026-06-30", 2), ...on("2026-06-30", 1, "source.added"), ...on("2020-01-01", 9)], today);
    expect(quiet.days).toHaveLength(CHART_DAYS);
    expect(quiet.days.at(-1)).toEqual({ day: "2026-06-30", total: 3, dots: ["writing", "writing", "sources"] });
    expect(quiet.days.reduce((n, d) => n + d.total, 0)).toBe(3);
    const busy = activityChart(on("2026-06-29", 100), today);
    expect(busy.per).toBe(5);
    expect(busy.days.at(-2)!.dots).toHaveLength(20);
    expect(activityChart([], today).per).toBe(1);
  });
});

it("goalLabel names the goal only if there is one", () => {
  expect(goalLabel(101, 1400)).toBe("101 of 1,400 words");
  expect(goalLabel(1, null)).toBe("1 word");
});
