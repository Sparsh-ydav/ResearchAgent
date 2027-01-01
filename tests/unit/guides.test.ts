import { describe, expect, it } from "vitest";
import { GOAL_DOTS, MAX_GOAL, goalDots, guideFor, parseGoal } from "@/lib/guides";

describe("guideFor", () => {
  it.each([
    ["Abstract", "abstract"],
    ["1. Introduction", "introduction"],
    ["Background", "introduction"],
    ["Literature Review", "literature review"],
    ["2.1 Related work", "literature review"],
    ["Theoretical background", "literature review"],
    ["Methodology", "methodology"],
    ["Materials and methods", "methodology"],
    ["RESULTS", "results"],
    ["Results and Discussion", "results and discussion"],
    ["Findings", "results"],
    ["Discussion", "discussion"],
    ["Discussion and conclusion", "discussion"],
    ["Conclusions", "conclusion"],
    ["References", "references"],
    ["Works cited", "references"],
    ["Frame of reference", "section"],
    ["Acknowledgements", "section"],
    ["2024", "section"],
    ["", "section"],
  ])("%j gets the guide for %s", (title, name) => {
    expect(guideFor(title).name).toBe(name);
  });

  it("asks three to five questions", () => {
    for (const title of ["Abstract", "Introduction", "Literature review", "Methods", "Results", "Results and discussion", "Discussion", "Conclusion", "References", "Other"]) {
      const { questions } = guideFor(title);
      expect(questions.length).toBeGreaterThanOrEqual(3);
      expect(questions.length).toBeLessThanOrEqual(5);
      for (const q of questions) expect(q).toMatch(/\?/);
    }
  });
});

describe("word goals", () => {
  it("fills a dot for each full twentieth", () => {
    expect(goalDots(0, 400)).toBe(0);
    expect(goalDots(19, 400)).toBe(0);
    expect(goalDots(20, 400)).toBe(1);
    expect(goalDots(101, 400)).toBe(5);
    expect(goalDots(399, 400)).toBe(GOAL_DOTS - 1);
    expect(goalDots(400, 400)).toBe(GOAL_DOTS);
    expect(goalDots(9000, 400)).toBe(GOAL_DOTS);
    expect(goalDots(1, 3)).toBe(6);
  });
  it.each([
    ["400", 400],
    [" 1,500 ", 1500],
    ["1 500", 1500],
    ["100,000", MAX_GOAL],
    ["100001", null],
    ["0", null],
    ["-5", null],
    ["12.5", null],
    ["1,5", null],
    ["4e2", null],
    ["many", null],
    ["", null],
  ])("reads %j", (raw, goal) => {
    expect(parseGoal(raw)).toBe(goal);
  });
});
