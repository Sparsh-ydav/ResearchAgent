import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/format";

describe("formatDate", () => {
  it("does not shift calendar dates across time zones", () => {
    expect(formatDate("2027-03-01")).toBe("1 Mar 2027");
  });
});
