/**
 * Sign-in is TEMPORARILY OPTIONAL. Visitors without a session get an anonymous Supabase session,
 * so RLS and roles keep working; email sign-in at /login still works but isn't required.
 *
 * To make sign-in mandatory again: set REQUIRE_SIGN_IN=1, or change the default below to true.
 */
export function signInRequired(): boolean {
  const v = process.env.REQUIRE_SIGN_IN?.toLowerCase();
  if (v === "1" || v === "true") return true;
  if (v === "0" || v === "false") return false;
  return false; // default while sign-in is optional
}
