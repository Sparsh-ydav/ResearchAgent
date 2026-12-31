import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, isSessionCookie, isTemporary } from "./session";
import { publicEnv } from "@/lib/env";
import { signInRequired } from "@/lib/auth-mode";

/** Longest a visitor waits for Supabase Auth before being told to try again. */
const PATIENCE_MS = 8_000;

const BUSY = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Back in a moment · ResearchMate</title>
<body style="margin:0;padding:12vh 6vw;background:#e8edf3;color:#0f1430;font:18px/1.5 system-ui,sans-serif">
<h1 style="font:700 48px/1 Georgia,serif;margin:0 0 20px">Back in a moment</h1>
<p style="max-width:52ch">We can't reach your account right now. Nothing is lost, and you're still signed in. Please try again shortly.</p>
<p><a href="" style="color:inherit;font-weight:700">Try again</a></p>`;

/**
 * Refreshes the session on the pages that need an account (see src/middleware.ts for which).
 *
 * Someone who has a session keeps it, whatever happens to Supabase: a guest's cookie is the only
 * key to their projects, so it is never replaced by a new account. Only a visitor who has never
 * had one is sent to open a guest account, or to sign in.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const path = request.nextUrl.pathname;
  const had = request.cookies.getAll().filter((c) => isSessionCookie(c.name));
  const isPublic = path === "/login" || path.startsWith("/login/") || path === "/guest";

  if (had.length) {
    const supabase = createServerClient(publicEnv.supabaseUrl(), publicEnv.supabaseKey(), {
      cookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const late = new Promise<"late">((resolve) => setTimeout(resolve, PATIENCE_MS, "late"));
    const result = await Promise.race([supabase.auth.getUser(), late]);

    if (result !== "late" && result.data.user) return response;
    if (isPublic) return response;
    if (result === "late" || isTemporary(result.error)) {
      console.error("Supabase Auth didn't answer:", result === "late" ? "timed out" : result.error?.message);
      return new NextResponse(BUSY, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "15" } });
    }
  }
  // A form or autosave gets its page's own answer ("Your session has expired"), not another page.
  // Not `response`: a changed cookie makes Next.js redraw the page, which would close an open editor.
  if (request.method !== "GET") return NextResponse.next();
  if (isPublic) return response;

  const url = request.nextUrl.clone();
  // An invite can only be accepted with the address it was sent to, so a guest account is no help.
  url.pathname = had.length || signInRequired() || path.startsWith("/invite") ? "/login" : "/guest";
  url.search = "";
  url.searchParams.set("next", path + request.nextUrl.search);
  if (had.length) url.searchParams.set("error", "session");
  const away = NextResponse.redirect(url);
  // A session that has ended can't come back; without this, "Use as guest" would lead here again.
  had.forEach((c) => away.cookies.set(c.name, "", { path: "/", maxAge: 0 }));
  return away;
}
