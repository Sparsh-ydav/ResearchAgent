import type { EmailOtpType, SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isTemporary } from "@/lib/supabase/session";
import { publicEnv } from "@/lib/env";
import { confirmDestination } from "@/lib/redirect";
import { ROLE_COOKIE, parseRole } from "@/lib/usual-role";

const site = () => publicEnv.siteUrl();
const go = (path: string) => NextResponse.redirect(new URL(path, site()), { status: 303 });

/** Back to the sign-in page, which explains the reason (see LINK_PROBLEMS there) and still knows `next`. */
function failed(next: string, error?: { name: string; code?: string; status?: number } | null) {
  const reason = error?.name === "AuthPKCECodeVerifierMissingError" ? "browser" : error && isTemporary(error) ? "later" : "link";
  return go(`/login?error=${reason}&next=${encodeURIComponent(next)}`);
}

/** Notes down whether they said they are a student or a professor. Signing in doesn't depend on it. */
async function keepRole(auth: SupabaseClient["auth"]) {
  const jar = await cookies();
  const role = parseRole(jar.get(ROLE_COOKIE)?.value);
  if (!role) return;
  jar.delete(ROLE_COOKIE);
  const { error } = await auth.updateUser({ data: { usual_role: role } }).catch((error: Error) => ({ error }));
  if (error) console.error("Couldn't save someone's usual role:", error.message);
}

/**
 * Landing point for sign-in emails, which arrive in one of two forms:
 *   ?code=...        Supabase's standard email. Only works in the browser that asked for the link,
 *                    so it can be used straight away.
 *   ?token_hash=...  Our own template (supabase/templates/magic_link.html). Works on any device, so
 *                    a person has to press a button first: mail filters open links before people do,
 *                    and would use it up.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = confirmDestination(params.get("next"), site());
  const code = params.get("code");
  if (code) {
    const { auth } = await createClient();
    const { error } = await auth.exchangeCodeForSession(code);
    if (error) return failed(next, error);
    await keepRole(auth);
    return go(next);
  }
  const [tokenHash, type] = [params.get("token_hash"), params.get("type")];
  if (!tokenHash || !type) return failed(next);
  return go(`/login/link?${new URLSearchParams({ token_hash: tokenHash, type, next })}`);
}

/** The button on /login/link. */
export async function POST(request: NextRequest) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return new NextResponse(null, { status: 403 });
  const form = await request.formData();
  const next = confirmDestination(String(form.get("next") ?? ""), site());
  const { auth } = await createClient();
  const { error } = await auth.verifyOtp({ type: String(form.get("type")) as EmailOtpType, token_hash: String(form.get("token_hash")) });
  if (error) return failed(next, error);
  await keepRole(auth);
  return go(next);
}
