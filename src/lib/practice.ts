/** The made-up professor of every practice project. Nobody can sign in as them. See start_practice() in supabase/migrations. */
export const SAMPLE_PROFESSOR = "00000000-0000-4000-8000-000000000001";

/** How to reach a member, beside their name. */
export function memberContact({ id, email }: { id: string; email: string | null }): string {
  return email ?? (id === SAMPLE_PROFESSOR ? "made up, for practice" : "guest, no email");
}
