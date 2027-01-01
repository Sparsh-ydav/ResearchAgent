/** Where a page stands with the person it was opened by. Pure, so that every case can be tested. */
export type Standing =
  | { is: "alive" }
  /** The session is over. `onPurpose`: this person signed out, in this browser. */
  | { is: "ended"; onPurpose: boolean }
  /** Somebody else is signed in now. `sameAddress`: a new account with the same address. */
  | { is: "other"; email: string | null; sameAddress: boolean };

/** What this browser, or Supabase, says about who is signed in. */
export type Answer = { found: "someone"; userId: string; email: string | null } | { found: "no one" } | { found: "no answer" };

export type PageOwner = { userId: string; email: string | null };

const address = (email: string | null) => email?.trim().toLowerCase() || null;

export function nextStanding(now: Standing, answer: Answer, owner: PageOwner, signedOutHere: boolean): Standing {
  // No answer proves nothing: whoever was signed in still is, and whoever wasn't still isn't.
  if (answer.found === "no answer") return now;
  if (answer.found === "no one") return now.is === "ended" ? now : { is: "ended", onPurpose: signedOutHere };
  if (answer.userId === owner.userId) return { is: "alive" };
  const email = address(answer.email);
  return { is: "other", email, sameAddress: !!email && email === address(owner.email) };
}

/** A session seen alive this recently isn't checked with Supabase again just because the window got the focus. */
export const TRUST_MS = 60_000;

/** The browser's own copy says little if we have reason to doubt it, or haven't asked Supabase for a while. */
export function mustAsk(now: Standing, doubt: boolean, confirmedAt: number, time: number): boolean {
  return doubt || now.is !== "alive" || time - confirmedAt > TRUST_MS || time < confirmedAt;
}

/** How long to wait after that many attempts without an answer. */
export function retryIn(failures: number): number {
  return [2_000, 5_000, 15_000, 30_000][failures - 1] ?? 60_000;
}
