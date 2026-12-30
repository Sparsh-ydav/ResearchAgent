import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { confirmDestination } from "@/lib/redirect";

/**
 * Landing point for sign-in emails, which arrive in one of two forms:
 *   ?code=...        Supabase's standard email. Works in the browser that asked for the link.
 *   ?token_hash=...  Our own template (supabase/templates/magic_link.html). Works on any device.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const site = publicEnv.siteUrl();
  const next = confirmDestination(params.get("next"), site);

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;

  if (code || (tokenHash && type)) {
    const { auth } = await createClient();
    const { error } = code
      ? await auth.exchangeCodeForSession(code)
      : await auth.verifyOtp({ type: type!, token_hash: tokenHash! });
    if (!error) return NextResponse.redirect(new URL(next, site));
  }

  const failed = new URL("/login", site);
  failed.searchParams.set("error", "link");
  failed.searchParams.set("next", next);
  return NextResponse.redirect(failed);
}
