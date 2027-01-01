import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSession } from "@/lib/supabase/middleware";
import { mustAsk, nextStanding, retryIn, type Standing } from "@/components/session/standing";
import { PAGE_SESSION, PAGE_USER, hasEnded, isSessionCookie, isTemporary, patientFetch } from "@/lib/supabase/session";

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
const visit = (path: string, cookie?: string, method = "GET", headers: Record<string, string> = {}) =>
  updateSession(new NextRequest(SITE + path, { method, headers: { ...headers, ...(cookie && { cookie }) } }));
const inBackground = { "sec-fetch-dest": "empty", [PAGE_USER]: "u1" };
/** The cookies that the page or action behind the middleware gets to see. */
const passedOn = (r: Response) => r.headers.get("x-middleware-request-cookie");
const gone = () => Response.json({ code: "session_not_found", message: "gone" }, { status: 403 });
const where = (r: Response) => r.headers.get("location")?.replace(SITE, "");

const expired = `${COOKIE}=base64-${b64({ ...session, expires_at: 1 })}`;
/** An answer as Supabase sends it, with its version, without which the client ignores the code. */
const refusal = (code: string, status: number) => Response.json({ code, message: code }, { status, headers: { "x-supabase-api-version": "2024-01-01" } });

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

describe("a session that can't be renewed just now", () => {
  it.each([
    ["too many requests", refusal("over_request_rate_limit", 429)],
    ["a wrong key on our side", Response.json({ message: "Invalid API key" }, { status: 401 })],
    ["an answer we don't know", refusal("something_new", 400)],
  ])("is kept after %s", async (_, answer) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    auth.mockImplementation(() => answer.clone());
    for (const path of ["/projects", "/login", "/guest"]) {
      const visiting = visit(path, expired);
      await vi.advanceTimersByTimeAsync(9_000);
      const r = await visiting;
      expect([r.status, r.headers.get("set-cookie")]).toEqual([503, null]);
    }
    vi.useRealTimers();
  });

  it("ends when Supabase says it is over", async () => {
    auth.mockImplementation(() => refusal("refresh_token_not_found", 400));
    const r = await visit("/projects", expired);
    expect(where(r)).toContain("error=session");
    expect(r.headers.get("set-cookie")).toMatch(/Max-Age=0/);
  });

  it("is renewed when only the short-lived half is refused", async () => {
    const token = session.access_token;
    auth.mockImplementation((url) =>
      url.includes("/token") ? Response.json({ ...session, access_token: token, refresh_token: "r2", user: { id: "u1", aud: "authenticated" } }) : refusal("bad_jwt", 403),
    );
    const r = await visit("/projects", signedIn);
    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toContain(COOKIE);
  });
});

describe("what an open page asks for after its session ended", () => {
  beforeEach(() => void auth.mockImplementation(gone));

  it("refreshes and links: a plain refusal, and the cookie is left for the page to deal with", async () => {
    for (const cookie of [signedIn, undefined]) {
      const r = await visit("/projects/x", cookie, "GET", inBackground);
      expect([r.status, where(r), r.headers.get("set-cookie"), r.headers.get(PAGE_SESSION)]).toEqual([401, undefined, null, "ended"]);
      expect(r.headers.get("content-type")).toContain("text/plain");
    }
  });

  it("forms and autosave: go through without a session, so that they give their own answer", async () => {
    const r = await visit("/projects/x", signedIn, "POST", inBackground);
    expect([r.status, r.headers.get("set-cookie"), r.headers.get(PAGE_SESSION)]).toEqual([200, null, "ended"]);
    expect(passedOn(r) ?? "").not.toContain(COOKIE);
  });
});

describe("a page whose browser now belongs to someone else", () => {
  beforeEach(() => void auth.mockImplementation(() => Response.json({ id: "u2", aud: "authenticated" })));

  it("can't save or load anything in the other person's name", async () => {
    const save = await visit("/projects/x", signedIn, "POST", inBackground);
    expect([save.headers.get(PAGE_SESSION), passedOn(save) ?? ""]).toEqual(["other", ""]);
    const load = await visit("/projects/x", signedIn, "GET", inBackground);
    expect([load.status, load.headers.get(PAGE_SESSION)]).toEqual([401, "other"]);
  });
  it("doesn't stop the other person's own pages", async () => {
    expect((await visit("/projects/x", signedIn)).status).toBe(200);
    expect((await visit("/projects/x", signedIn, "POST", { [PAGE_USER]: "u2" })).headers.get(PAGE_SESSION)).toBeNull();
  });
});

describe("files without a session", () => {
  it.each([
    ["/projects/x/sources/y/file", "/projects/x/sources/y/file"],
    ["/projects/x/download?format=docx", "/projects/x/read"],
  ])("%s answers with a refusal, never with the sign-in page", async (path, next) => {
    for (const cookie of [signedIn, undefined]) {
      auth.mockImplementation(gone);
      const r = await visit(path, cookie, "GET", { "sec-fetch-dest": "document" });
      expect([r.status, where(r)]).toEqual([401, undefined]);
      expect(await r.text()).toContain(`/login?next=${encodeURIComponent(next)}`);
    }
  });
  it("says so in plain text when a script asked", async () => {
    auth.mockImplementation(gone);
    expect(await (await visit("/projects/x/download", signedIn, "GET", inBackground)).text()).toMatch(/^You're signed out/);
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

it("only calls a session ended when Supabase says so", () => {
  const over = [{ name: "AuthSessionMissingError", status: 400 }, { code: "refresh_token_not_found", status: 400 }, { code: "user_not_found", status: 403 }, { status: 403 }];
  const unsure = [null, { status: 401 }, { status: 429 }, { status: 500 }, { status: 0 }, { code: "bad_jwt", status: 403 }, { code: "over_request_rate_limit", status: 429 }];
  expect([over.every(hasEnded), unsure.some(hasEnded)]).toEqual([true, false]);
});

it("makes a refused renewal look like an outage, and leaves every other answer alone", async () => {
  const renew = "https://abc.supabase.co/auth/v1/token?grant_type=refresh_token";
  const status = async (url: string, answer: Response) => (await patientFetch(async () => answer)(url)).status;
  expect(await status(renew, refusal("over_request_rate_limit", 429))).toBe(503);
  expect(await status(renew, refusal("refresh_token_not_found", 400))).toBe(400);
  expect(await status("https://abc.supabase.co/auth/v1/otp", refusal("over_email_send_rate_limit", 429))).toBe(429);
});

describe("where an open page stands", () => {
  const owner = { userId: "u1", email: "ada@example.org" };
  const alive: Standing = { is: "alive" };
  const ended: Standing = { is: "ended", onPurpose: false };
  const ada = { found: "someone", userId: "u1", email: "ada@example.org" } as const;

  it("ends when nobody is signed in, and says so if that was on purpose", () => {
    expect(nextStanding(alive, { found: "no one" }, owner, false)).toEqual(ended);
    expect(nextStanding(alive, { found: "no one" }, owner, true)).toEqual({ is: "ended", onPurpose: true });
    expect(nextStanding(ended, { found: "no one" }, owner, true)).toBe(ended);
  });
  it("changes nothing without an answer", () => {
    for (const now of [alive, ended]) expect(nextStanding(now, { found: "no answer" }, owner, false)).toBe(now);
  });
  it("carries on only for the same person", () => {
    expect(nextStanding(ended, ada, owner, false)).toEqual(alive);
    expect(nextStanding(ended, { ...ada, userId: "u2", email: "Bob@example.org" }, owner, false)).toEqual({ is: "other", email: "bob@example.org", sameAddress: false });
  });
  it("knows a new account with the old address, and two guests, as different people", () => {
    expect(nextStanding(alive, { ...ada, userId: "u9", email: "Ada@example.org" }, owner, false)).toMatchObject({ is: "other", sameAddress: true });
    expect(nextStanding(alive, { ...ada, userId: "u9", email: null }, { userId: "u1", email: null }, false)).toMatchObject({ is: "other", sameAddress: false });
  });
  it("asks Supabase when in doubt, after a while, or to end a wait, but not at every focus", () => {
    expect(mustAsk(alive, false, 1_000, 30_000)).toBe(false);
    expect([mustAsk(alive, true, 1_000, 2_000), mustAsk(alive, false, 1_000, 90_000), mustAsk(ended, false, 1_000, 2_000)]).toEqual([true, true, true]);
    expect(mustAsk(alive, false, 90_000, 1_000)).toBe(true); // the clock was set back
  });
  it("waits longer after each failure, up to a minute", () => {
    expect([1, 2, 3, 4, 5, 50].map(retryIn)).toEqual([2_000, 5_000, 15_000, 30_000, 60_000, 60_000]);
  });
});
