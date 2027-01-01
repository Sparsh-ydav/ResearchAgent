import { describe, expect, it } from "vitest";
import { parseRole, usualRole } from "@/lib/usual-role";

describe("usual role", () => {
  it("takes the two roles and nothing else", () => {
    expect(parseRole("student")).toBe("student");
    expect(parseRole("professor")).toBe("professor");
    for (const other of ["admin", "Student", "", null, undefined, 1]) expect(parseRole(other)).toBeNull();
  });

  it("reads what the account says, if it says anything", () => {
    expect(usualRole({ user_metadata: { usual_role: "student" } })).toBe("student");
    expect(usualRole({ user_metadata: { usual_role: "owner" } })).toBeNull();
    expect(usualRole({ user_metadata: {} })).toBeNull();
    expect(usualRole(null)).toBeNull();
  });
});
