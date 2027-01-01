import type { User } from "@supabase/supabase-js";
import type { MemberRole } from "@/lib/database.types";

/**
 * What someone says they are when they sign in. It decides what the site shows them first and gives
 * no rights: those come from their role on each project, which only the database hands out.
 */
export type UsualRole = MemberRole;

/** Keeps the answer from asking for a sign-in link until the link is opened, in the same browser. */
export const ROLE_COOKIE = "researchmate-role";

export function parseRole(value: unknown): UsualRole | null {
  return value === "student" || value === "professor" ? value : null;
}

export const usualRole = (user: Pick<User, "user_metadata"> | null | undefined) => parseRole(user?.user_metadata?.usual_role);
