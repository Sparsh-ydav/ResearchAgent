import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import type { SendResult } from "@/components/session/sign-in-form";
import { publicEnv } from "@/lib/env";
import { confirmUrl, safeNextPath } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";
import { cookieOptions, findUser } from "@/lib/supabase/session";
import { ROLE_COOKIE, parseRole } from "@/lib/usual-role";
import { isValidEmail, normalizeEmail } from "@/lib/validation";

const answer = (result: SendResult) => Response.json(result, { headers: { "Cache-Control": "no-store" } });

const FAILED = "We couldn't send the sign-in email. Please try again in a minute.";
/** The address belongs to another account. */
const TAKEN = ["email_exists", "user_already_exists"];

/** Supabase says "you can only request this after 43 seconds". */
function tooSoon(message: string): SendResult {
  const wait = Number(/after (\d+) seconds?/.exec(message)?.[1]) || 60;
  return { error: `We sent an email a moment ago. You can ask for another in ${wait} seconds.`, wait };
}

/**
 * Emails a sign-in link. Not a server action: those redraw the page when a cookie changes, and asking
 * for a link sets one. On a page whose session has ended, that would close the editor behind the dialog.
 */
export async function POST(request: NextRequest) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return new Response(null, { status: 403 });

  const form = await request.formData();
  const email = normalizeEmail(form.get("email"));
  if (!isValidEmail(email)) return answer({ error: "Enter a full email address, like name@university.ac.uk.", field: true });

  // Kept in this browser until the link is opened: before that, we don't know whose account it is for.
  const role = parseRole(form.get("role"));
  if (role) (await cookies()).set(ROLE_COOKIE, role, { ...cookieOptions, httpOnly: true, sameSite: "lax", path: "/", maxAge: 3600 });

  const site = publicEnv.siteUrl();
  const emailRedirectTo = confirmUrl(safeNextPath(String(form.get("next") ?? ""), site), site);
  const { auth } = await createClient();

  // A guest keeps their account, and its projects, by adding an address to it. That fails if the
  // address has an account already; then this is an ordinary sign-in, as the page warns. Any other
  // failure must stop here, or the guest would lose their projects to a moment's trouble.
  const { user, ended } = await findUser(auth);
  if (!user && !ended) return answer({ error: FAILED });
  if (user?.is_anonymous) {
    const { error } = await auth.updateUser({ email }, { emailRedirectTo });
    if (!error) return answer({ sentTo: email });
    if (error.status === 429) return answer(tooSoon(error.message));
    if (error.code ? !TAKEN.includes(error.code) : error.status !== 422) return answer({ error: FAILED });
  }

  const { error } = await auth.signInWithOtp({ email, options: { emailRedirectTo, shouldCreateUser: true } });
  if (error?.status === 429) return answer(tooSoon(error.message));
  if (error) {
    console.error("Couldn't send a sign-in email:", error.message);
    return answer({ error: FAILED });
  }
  return answer({ sentTo: email });
}
