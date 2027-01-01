import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { PAGE_SESSION, PAGE_USER, cookieOptions, findUser, isSessionCookie, patientFetch } from "./session";
import { publicEnv } from "@/lib/env";
import { signInRequired } from "@/lib/auth-mode";

/** Longest a visitor waits for Supabase Auth before being told to try again. */
const PATIENCE_MS = 8_000;

const NO_STORE = { "Cache-Control": "no-store" };

/** A small page of its own, for when the app's pages can't be shown. */
function plainPage(status: number, title: string, text: string, link: { href: string; label: string }, headers = {}) {
  return new NextResponse(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${title} · ResearchMate</title>
<body style="margin:0;padding:12vh 6vw;background:#e8edf3;color:#0f1430;font:18px/1.5 system-ui,sans-serif">
<h1 style="font:700 48px/1 Georgia,serif;margin:0 0 20px">${title}</h1>
<p style="max-width:52ch">${text}</p>
<p><a href="${link.href}" style="display:inline-block;padding:10px 0;color:inherit;font-weight:700">${link.label}</a></p>`,
    { status, headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8", ...headers } },
  );
}

/** Addresses that answer with a file. A sign-in page must never arrive in its place. */
const FILE = /^(\/projects\/.+)\/(file|download|package)$/;

/**
 * Refreshes the session on the pages that need an account (see src/middleware.ts for which).
 *
 * Someone who has a session keeps it, whatever happens to Supabase: a guest's cookie is the only
 * key to their projects, so it is never replaced by a new account. Only a visitor who has never
 * had one is sent to open a guest account, or to sign in.
 *
 * What an open page asks for in the background (links, refreshes, forms, autosave) never gets the
 * sign-in page. It gets PAGE_SESSION, and the page itself says what happened: see session-watch.tsx.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const path = request.nextUrl.pathname;
  const had = request.cookies.getAll().filter((c) => isSessionCookie(c.name));
  const isPublic = path === "/login" || path.startsWith("/login/") || path === "/guest";
  const pageUser = request.headers.get(PAGE_USER);
  let news: "ended" | "other" = "ended";

  if (had.length) {
    const supabase = createServerClient(publicEnv.supabaseUrl(), publicEnv.supabaseKey(), {
      cookieOptions,
      global: { fetch: patientFetch() },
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
    const found = await Promise.race([findUser(supabase.auth), late]);

    if (found === "late" || (!found.user && !found.ended)) {
      console.error("Supabase Auth didn't answer:", found === "late" ? "timed out" : found.problem);
      const text = "We can't reach your account right now. Nothing is lost, and you're still signed in. Please try again shortly.";
      return plainPage(503, "Back in a moment", text, { href: "", label: "Try again" }, { "Retry-After": "15" });
    }
    if (found.user) {
      if (!pageUser || pageUser === found.user.id || isPublic) return response;
      news = "other";
    }
  }

  const lapsed = had.length > 0 || !!pageUser;
  const forget = (answer: NextResponse) => {
    had.forEach((c) => answer.cookies.set(c.name, "", { path: "/", maxAge: 0 }));
    return answer;
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    if (!lapsed) return NextResponse.next();
    // A form or autosave gets its page's own answer ("Your session has expired"), not another page. The
    // session is left out, so nothing is done in someone else's name. Cookies are not touched here or in
    // the action: a changed cookie makes Next.js redraw the page, which would close an open editor.
    had.forEach((c) => request.cookies.delete(c.name));
    return NextResponse.next({ request, headers: { [PAGE_SESSION]: news } });
  }
  if (isPublic) return had.length ? forget(response) : response;

  // "empty" is a request made by a script. Browsers that don't send this header get the page.
  const inBackground = request.headers.get("sec-fetch-dest") === "empty";
  if (lapsed && inBackground) {
    return new NextResponse("You're signed out. Sign in again, then try once more.", {
      status: 401,
      headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8", [PAGE_SESSION]: news },
    });
  }

  const file = FILE.exec(path);
  if (file) {
    // A PDF opens in its tab, so signing in can lead back to it. A download would leave an empty tab.
    const next = file[2] === "file" ? path : file[2] === "download" ? `${file[1]}/read` : file[1];
    const text = "This file is only for people on the project, so we need to know who you are. After signing in you can open it again.";
    return plainPage(401, "Sign in for this file", text, { href: `/login?next=${encodeURIComponent(next)}`, label: "Sign in" });
  }

  const url = request.nextUrl.clone();
  // An invite can only be accepted with the address it was sent to, so a guest account is no help.
  url.pathname = had.length || signInRequired() || path.startsWith("/invite") ? "/login" : "/guest";
  url.search = "";
  url.searchParams.set("next", path + request.nextUrl.search);
  if (had.length) url.searchParams.set("error", "session");
  // A session that has ended can't come back; without this, "Use as a professor (guest)" would lead here again.
  return forget(NextResponse.redirect(url));
}
