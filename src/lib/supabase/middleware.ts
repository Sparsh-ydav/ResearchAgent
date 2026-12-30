import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { signInRequired } from "@/lib/auth-mode";

const PUBLIC_PATHS = ["/login", "/auth/"];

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
  const isPublic = path === "/" || PUBLIC_PATHS.some((p) => path === p || path.startsWith(p));

  if (!data.user && !isPublic && !signInRequired()) {
    // setAll() above writes the new session cookies onto `response`.
    const { error } = await supabase.auth.signInAnonymously();
    if (!error) return response;
    console.error("Anonymous sign-in failed; falling back to /login:", error.message);
  }

  if (!data.user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return response;
}
