import { describe, expect, it } from "vitest";
import { backToOpenPage, cameFrom, confirmDestination, confirmUrl, safeNextPath } from "@/lib/redirect";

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

describe("sign-in email round trip", () => {
  it("standard email: the page comes back through next", () => {
    const next = new URL(confirmUrl("/invite/tok?x=1", SITE)).searchParams.get("next");
    expect(confirmDestination(next, SITE)).toBe("/invite/tok?x=1");
  });

  it("custom template: unwraps the confirm URL it was given", () => {
    expect(confirmDestination(confirmUrl("/invite/tok", SITE), SITE)).toBe("/invite/tok");
    // The template does not encode RedirectTo, so the nested query can arrive bare.
    expect(confirmDestination(`${SITE}/auth/confirm?next=/invite/tok`, SITE)).toBe("/invite/tok");
  });

  it("never loops back to an auth route or leaves the site", () => {
    expect(confirmDestination("/auth/confirm", SITE)).toBe("/projects");
    expect(confirmDestination(confirmUrl("/auth/confirm?next=/auth/confirm", SITE), SITE)).toBe("/projects");
    expect(confirmDestination(confirmUrl("https://evil.example", SITE), SITE)).toBe("/projects");
    expect(confirmDestination(null, SITE)).toBe("/projects");
  });
});

describe("finding the way back", () => {
  it("to a page that is still open, through the email and back with its query", () => {
    const path = "/projects/a/paper/b?note=1&x=2#end";
    const landed = confirmDestination(new URL(confirmUrl(backToOpenPage(path), SITE)).searchParams.get("next"), SITE);
    expect(safeNextPath(new URL(landed, SITE).searchParams.get("next"), SITE)).toBe(path);
  });
  it("from the page before, if it is one of ours worth returning to", () => {
    expect(cameFrom(`${SITE}/projects/a/sources?sort=year`, SITE)).toBe("/projects/a/sources?sort=year");
    for (const from of [null, `${SITE}/`, `${SITE}/login?out=1`, `${SITE}/projectsx`, "https://evil.example/projects"]) expect(cameFrom(from, SITE)).toBeNull();
  });
});
