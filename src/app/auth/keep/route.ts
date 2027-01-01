import type { NextRequest } from "next/server";
import { DEFAULT_COOKIE_OPTIONS } from "@supabase/ssr";
import { NextResponse } from "next/server";
import { cookieOptions, isSessionCookie } from "@/lib/supabase/session";

/**
 * Sends the session cookie back unchanged. Safari deletes a cookie that a script wrote after seven
 * days, and the browser's own renewals are written by a script. One that the server sent lasts.
 */
export function POST(request: NextRequest) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return new NextResponse(null, { status: 403 });
  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  for (const { name, value } of request.cookies.getAll()) {
    if (isSessionCookie(name)) response.cookies.set(name, value, { ...DEFAULT_COOKIE_OPTIONS, ...cookieOptions });
  }
  return response;
}
