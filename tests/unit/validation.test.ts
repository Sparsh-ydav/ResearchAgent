import { describe, expect, it } from "vitest";
import { inviteUrl, isValidEmail, normalizeEmail, parseContactInput, parseProjectInput } from "@/lib/validation";

const form = (o: Record<string, string>) => new Map(Object.entries(o));
const TODAY = new Date("2026-12-19T12:00:00Z");

describe("parseProjectInput", () => {
  it("accepts a valid project and trims fields", () => {
    const r = parseProjectInput(
      form({ title: "  Soil study ", description: " d ", deadline: "2027-03-01", citation_style: "ieee" }),
      TODAY,
    );
    expect(r).toEqual({
      ok: true,
      value: { title: "Soil study", description: "d", deadline: "2027-03-01", citation_style: "ieee" },
    });
  });

  it("defaults citation style to APA and allows no deadline", () => {
    const r = parseProjectInput(form({ title: "T" }), TODAY);
    expect(r.ok && r.value).toMatchObject({ deadline: null, citation_style: "apa" });
  });

  it("allows a deadline of today", () => {
    expect(parseProjectInput(form({ title: "T", deadline: "2026-12-19" }), TODAY).ok).toBe(true);
  });

  it("reports field errors", () => {
    const r = parseProjectInput(
      form({ title: " ", description: "x".repeat(5001), deadline: "2020-01-01", citation_style: "turabian" }),
      TODAY,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["citation_style", "deadline", "description", "title"]);
  });

  it("rejects malformed dates and over-long titles", () => {
    const r = parseProjectInput(form({ title: "x".repeat(201), deadline: "01/02/2027" }), TODAY);
    expect(!r.ok && r.errors).toMatchObject({ title: expect.any(String), deadline: "Enter a valid date." });
  });
});

describe("email helpers", () => {
  it("normalises case and whitespace", () => {
    expect(normalizeEmail("  Alice@Example.COM ")).toBe("alice@example.com");
    expect(normalizeEmail(undefined)).toBe("");
  });
  it.each([
    ["a@b.co", true],
    ["a@b", false],
    ["a b@c.de", false],
    ["", false],
  ])("isValidEmail(%s) = %s", (e, ok) => expect(isValidEmail(e)).toBe(ok));
});

describe("inviteUrl", () => {
  it("builds an encoded link without double slashes", () => {
    expect(inviteUrl("http://localhost:3000/", "ab/c")).toBe("http://localhost:3000/invite/ab%2Fc");
  });
});

describe("parseContactInput", () => {
  it("trims a message and counts a line break once", () => {
    const message = `${"x".repeat(2499)}\r\n${"y".repeat(2500)}`;
    expect(parseContactInput(form({ name: " Ada ", email: " Ada@Example.org ", message }))).toEqual({
      ok: true,
      value: { name: "Ada", email: "ada@example.org", message: message.replace("\r\n", "\n") },
    });
  });
  it("names every field with a problem", () => {
    const empty = parseContactInput(form({ name: " ", message: "\n" }));
    expect(!empty.ok && Object.keys(empty.errors).sort()).toEqual(["email", "message", "name"]);
    const long = parseContactInput(form({ name: "x".repeat(121), email: "a@b.cd", message: "x".repeat(5001) }));
    expect(!long.ok && Object.keys(long.errors).sort()).toEqual(["message", "name"]);
  });
});
