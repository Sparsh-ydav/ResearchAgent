import type { SupabaseClient, User } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/** Session cookies are sent over https only, except on a developer's own machine. */
export const cookieOptions = { secure: publicEnv.siteUrl().startsWith("https://") };

/** Sent by an open page with everything it asks for: whose page it is. */
export const PAGE_USER = "x-page-user";
/** Our answer when that person is no longer the one signed in here: "ended", or "other" for someone else. */
export const PAGE_SESSION = "x-page-session";

/** Supabase splits a session over sb-<ref>-auth-token, or .0, .1 and so on. The sign-in helper cookie isn't one. */
export function isSessionCookie(name: string): boolean {
  return /^sb-.+-auth-token(\.\d+)?$/.test(name);
}

const OVER = [
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_not_found",
  "user_banned",
];

type AuthProblem = { status?: number; name?: string; code?: string };

/**
 * True only if Supabase said that this session is over. Anything else (no answer, too many requests,
 * a wrong key on our side) may pass, and must never cost a guest the cookie that opens their projects.
 */
export function hasEnded(error: AuthProblem | null | undefined): boolean {
  if (!error) return false;
  if (error.name === "AuthSessionMissingError" || error.code === "session_not_found") return true;
  if (error.code) return OVER.includes(error.code);
  return error.status === 400 || error.status === 403;
}

/** True if asking again later could work: no answer, a server error, or too many requests. */
export function isTemporary(error: AuthProblem | null | undefined): boolean {
  if (!error) return false;
  return error.name === "AuthRetryableFetchError" || error.status === 0 || error.status === 429 || (error.status ?? 0) >= 500;
}

/**
 * The client throws a session away when a refresh fails with any answer it doesn't take for an outage,
 * "too many requests" included. This makes every answer that doesn't end the session look like one.
 */
export function patientFetch(send: typeof fetch = (input, init) => fetch(input, init)): typeof fetch {
  return async (input, init) => {
    const response = await send(input, init);
    const url = String(input instanceof Request ? input.url : input);
    if (response.ok || response.status >= 500 || !url.includes("/auth/v1/token?grant_type=refresh_token")) return response;
    const body = (await response.clone().json().catch(() => ({}))) as { code?: unknown; error_code?: unknown };
    const code = [body.code, body.error_code].find((c) => typeof c === "string") as string | undefined;
    return hasEnded({ status: response.status, code }) ? response : new Response("{}", { status: 503 });
  };
}

/** Who is signed in, checked with Supabase. Without a user, `ended` tells a finished session (or none) from an outage. */
export async function findUser(auth: SupabaseClient["auth"]): Promise<{ user: User | null; ended: boolean; problem?: string }> {
  let { data, error } = (await auth.getUser()) as { data: { user: User | null }; error: AuthProblem & { message?: string } | null };
  // The short-lived half of the session is no good, as after a change of signing keys. The other half may be.
  if (error?.code === "bad_jwt") ({ data, error } = await auth.refreshSession());
  return { user: data.user, ended: !data.user && (!error || hasEnded(error)), problem: error?.message };
}
