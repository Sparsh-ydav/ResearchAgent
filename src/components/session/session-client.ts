import { createClient } from "@/lib/supabase/client";
import { findUser, hasEnded } from "@/lib/supabase/session";
import type { Answer } from "./standing";

const AUTH_COOKIE = /(?:^|;\s*)(sb-[^=;]+-auth-token(?:\.\d+)?)=([^;]+)/g;

/** The session cookies as they are, to notice a change cheaply. */
export const sessionCookies = () => [...document.cookie.matchAll(AUTH_COOKIE)].map((m) => m[0]).join(";");

/**
 * Who is signed in in this browser. This renews the session if it has run out, as after the computer
 * slept. With `thorough`, Supabase confirms it: a session ended elsewhere still looks fine from here.
 */
export async function whoIsHere(thorough: boolean): Promise<Answer> {
  try {
    const { auth } = createClient();
    const { data, error } = await auth.getSession();
    if (!data.session) return { found: !error || hasEnded(error) ? "no one" : "no answer" };
    if (!thorough) return { found: "someone", userId: data.session.user.id, email: data.session.user.email || null };
    const { user, ended } = await findUser(auth);
    if (user) return { found: "someone", userId: user.id, email: user.email || null };
    return { found: ended ? "no one" : "no answer" };
  } catch {
    return { found: "no answer" };
  }
}

/** Calls back whenever the session may have changed, in this tab or another. */
export function onSessionChange(callback: (event: string) => void): () => void {
  const { data } = createClient().auth.onAuthStateChange((event) => callback(event));
  return () => data.subscription.unsubscribe();
}
