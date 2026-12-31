import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { friendlyDbError } from "@/lib/errors";

describe("friendlyDbError", () => {
  it("passes through messages our SQL functions raise", () => {
    expect(friendlyDbError({ message: "invite has expired" })).toBe("Invite has expired.");
  });
  it("keeps capitals such as DOI", () => {
    expect(friendlyDbError({ message: "that DOI is not valid" })).toBe("That DOI is not valid.");
  });
  it("knows every message the migrations raise for users", () => {
    const dir = "supabase/migrations/";
    const sql = readdirSync(dir).map((f) => readFileSync(dir + f, "utf8")).join("\n");
    const raised = [...sql.matchAll(/raise exception '((?:[^']|\'\')+)'/g)].map((m) => m[1].replaceAll("''", "'"));
    // Triggers that only direct table writes can hit, which the app never makes.
    const internal = [/append-only/, /are immutable/];
    const missing = raised.filter((m) => !internal.some((r) => r.test(m)) && friendlyDbError({ message: m }, "") === "");
    expect(raised.length).toBeGreaterThan(20);
    expect(missing).toEqual([]);
  });
  it("hides anything else", () => {
    expect(friendlyDbError({ message: 'relation "x" does not exist' }, "Nope.")).toBe("Nope.");
    expect(friendlyDbError(null)).toMatch(/Something went wrong/);
  });
});
