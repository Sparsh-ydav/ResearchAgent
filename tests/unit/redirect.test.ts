import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/redirect";

const SITE = "http://localhost:3000";

describe("safeNextPath", () => {
  it("keeps same-origin paths with query and hash", () => {
    expect(safeNextPath("/projects/abc?tab=x#y", SITE)).toBe("/projects/abc?tab=x#y");
  });

  it("accepts absolute same-origin URLs (as echoed back by auth emails)", () => {
    expect(safeNextPath("http://localhost:3000/invite/tok", SITE)).toBe("/invite/tok");
  });

  it.each([
    "https://evil.example/phish",
    "//evil.example/phish",
    "/\\evil.example",
    "http://localhost:3001/x",
    "javascript:alert(1)",
  ])("rejects off-site target %s", (next) => {
    expect(safeNextPath(next, SITE)).toBe("/projects");
  });

  it("falls back when empty", () => {
    expect(safeNextPath(null, SITE)).toBe("/projects");
    expect(safeNextPath("", SITE, "/home")).toBe("/home");
  });
});
