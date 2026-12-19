import { describe, expect, it } from "vitest";
import { friendlyDbError } from "@/lib/errors";

describe("friendlyDbError", () => {
  it("passes through messages our SQL functions raise", () => {
    expect(friendlyDbError({ message: "invite has expired" })).toBe("Invite has expired.");
  });
  it("hides anything else", () => {
    expect(friendlyDbError({ message: 'relation "x" does not exist' }, "Nope.")).toBe("Nope.");
    expect(friendlyDbError(null)).toMatch(/Something went wrong/);
  });
});
