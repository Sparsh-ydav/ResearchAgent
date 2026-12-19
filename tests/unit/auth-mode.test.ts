import { afterEach, describe, expect, it, vi } from "vitest";
import { signInRequired } from "@/lib/auth-mode";

afterEach(() => vi.unstubAllEnvs());

describe("signInRequired", () => {
  it("is off by default while sign-in is optional", () => {
    vi.stubEnv("REQUIRE_SIGN_IN", undefined);
    expect(signInRequired()).toBe(false);
  });
  it.each(["1", "true", "TRUE"])("REQUIRE_SIGN_IN=%s turns it on", (v) => {
    vi.stubEnv("REQUIRE_SIGN_IN", v);
    expect(signInRequired()).toBe(true);
  });
  it("REQUIRE_SIGN_IN=0 keeps it off", () => {
    vi.stubEnv("REQUIRE_SIGN_IN", "0");
    expect(signInRequired()).toBe(false);
  });
});
