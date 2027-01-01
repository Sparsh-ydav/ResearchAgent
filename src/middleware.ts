import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export function middleware(request: NextRequest) {
  return updateSession(request);
}

/** Only pages with an account. The front page, robots.txt and figures don't depend on Supabase. */
export const config = {
  matcher: ["/projects/:path*", "/practice", "/invite/:path*", "/login/:path*", "/guest", "/account/:path*", "/people/:path*"],
};
