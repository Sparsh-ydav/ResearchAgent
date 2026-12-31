import { publicEnv } from "@/lib/env";

/** Session cookies are sent over https only, except on a developer's own machine. */
export const cookieOptions = { secure: publicEnv.siteUrl().startsWith("https://") };

/** Supabase splits a session over sb-<ref>-auth-token, or .0, .1 and so on. The sign-in helper cookie isn't one. */
export function isSessionCookie(name: string): boolean {
  return /^sb-.+-auth-token(\.\d+)?$/.test(name);
}

/** True if asking again later could work: no answer, a server error, or too many requests. */
export function isTemporary(error: { status?: number; name?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.name === "AuthRetryableFetchError" || error.status === 0 || error.status === 429 || (error.status ?? 0) >= 500;
}
