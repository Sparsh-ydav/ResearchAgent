import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSession } from "@/lib/supabase/middleware";
import { isSessionCookie, isTemporary } from "@/lib/supabase/session";

const SITE = "http://localhost:3000";
const COOKIE = "sb-abc-auth-token";
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const session = {
  access_token: `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`,
  refresh_token: "r",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: "u1" },
};
const signedIn = `${COOKIE}=base64-${b64(session)}`;
const visit = (path: string, cookie?: string, method = "GET") => updateSession(new NextRequest(SITE + path, { method, headers: cookie ? { cookie } : {} }));
const where = (r: Response) => r.headers.get("location")?.replace(SITE, "");

const auth = vi.fn<(url: string) => Response | Promise<Response>>();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "k");
  vi.stubGlobal("fetch", (url: string | URL) => Promise.resolve(auth(String(url))));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  auth.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("someone with a session", () => {
  it("goes straight through when Supabase confirms it", async () => {
    auth.mockImplementation(() => Response.json({ id: "u1", aud: "authenticated" }));
    const r = await visit("/projects", signedIn);
    expect([r.status, where(r)]).toEqual([200, undefined]);
  });

  it.each([500, 503, 429])("keeps it when Supabase answers %i, and is never given a new account", async (status) => {
    auth.mockImplementation(() => Response.json({ message: "oops" }, { status }));
    const r = await visit("/projects", signedIn);
    expect(r.status).toBe(503);
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(await r.text()).toContain("still signed in");
    for (const [url] of auth.mock.calls) expect(url).not.toContain("/signup");
  });

  it("keeps it when Supabase can't be reached at all", async () => {
    auth.mockImplementation(() => Promise.reject(new TypeError("fetch failed")));
    const r = await visit("/projects", signedIn);
    expect([r.status, r.headers.get("set-cookie")]).toEqual([503, null]);
  });

  it("is asked to sign in once it has really ended, and the dead cookie goes", async () => {
    auth.mockImplementation(() => Response.json({ code: "session_not_found", message: "gone" }, { status: 403 }));
    const r = await visit("/projects/x?y=1", signedIn);
    expect(where(r)).toBe("/login?next=%2Fprojects%2Fx%3Fy%3D1&error=session");
    expect(r.headers.get("set-cookie")).toMatch(new RegExp(`${COOKIE}=;.*Max-Age=0`));
  });

  it("gets a form's own answer rather than another page", async () => {
    auth.mockImplementation(() => Response.json({ code: "session_not_found" }, { status: 403 }));
    expect(where(await visit("/projects/x", signedIn, "POST"))).toBeUndefined();
  });
});

describe("a visitor without one", () => {
  it("is sent to open a guest account, without asking Supabase", async () => {
    expect(where(await visit("/projects"))).toBe("/guest?next=%2Fprojects");
    expect(auth).not.toHaveBeenCalled();
  });
  it("signs in to accept an invite", async () => {
    expect(where(await visit("/invite/tok"))).toBe("/login?next=%2Finvite%2Ftok");
  });
  it("signs in when guests are turned off", async () => {
    vi.stubEnv("REQUIRE_SIGN_IN", "1");
    expect(where(await visit("/projects"))).toBe("/login?next=%2Fprojects");
  });
  it("can always open the sign-in and guest pages", async () => {
    for (const path of ["/login", "/login/link?type=email", "/guest"]) expect((await visit(path)).status).toBe(200);
  });
});

it("tells session cookies from the sign-in helper cookie", () => {
  expect(["sb-a-auth-token", "sb-a-auth-token.0", "sb-a-auth-token.12"].every(isSessionCookie)).toBe(true);
  expect(["sb-a-auth-token-code-verifier", "other"].some(isSessionCookie)).toBe(false);
});

it("only calls an error temporary if trying again could help", () => {
  expect([{ status: 500 }, { status: 0 }, { status: 429 }, { name: "AuthRetryableFetchError" }].every(isTemporary)).toBe(true);
  expect([null, undefined, { status: 401 }, { status: 403 }, { name: "AuthSessionMissingError", status: 400 }].some(isTemporary)).toBe(false);
});
