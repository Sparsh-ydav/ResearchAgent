import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { signInRequired } from "@/lib/auth-mode";

/** Pages that need an account. Anything else is public, including addresses that don't exist. */
const APP_PATHS = ["/projects", "/invite"];

/**
 * Browsers may load a page before anyone asks for it, e.g. while its address is being typed.
 * Next.js hides its own prefetch header from middleware, so links to APP_PATHS that signed-out
 * people can see must also set prefetch={false}. tests/e2e/00-guest.spec.ts checks this.
 */
function isPrefetch(request: NextRequest) {
  return (request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "").includes("prefetch");
}

/**
 * Refreshes the auth session cookie on every request. Visitors without a session either get an
 * anonymous (guest) session, or, when sign-in is required, are sent to /login.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(publicEnv.supabaseUrl(), publicEnv.supabaseKey(), {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const needsAccount = APP_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
  if (data.user || !needsAccount) return response;

  // An empty answer makes the browser load the page for real if the person does open it.
  if (isPrefetch(request)) return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

  let guestFailed = false;
  if (!signInRequired()) {
    // setAll() above writes the new session cookies onto `response`.
    const { error } = await supabase.auth.signInAnonymously();
    if (!error) return response;
    console.error("Anonymous sign-in failed; falling back to /login:", error.message);
    guestFailed = true;
  }

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", path + request.nextUrl.search);
  if (guestFailed) url.searchParams.set("error", "guest");
  return NextResponse.redirect(url);
}
