import type { Metadata } from "next";
import { Sheet } from "@/components/sheet";
import { getUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Finish signing in", robots: { index: false }, referrer: "no-referrer" };

/** Where the link in our sign-in email leads. See src/app/auth/confirm/route.ts for why it asks. */
export default async function SignInLinkPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { token_hash = "", type = "", next = "" } = await searchParams;
  const { user } = await getUser();
  return (
    <Sheet figure={0} title="Welcome back" intro="Press the button to finish signing in on this device.">
      {user && (
        <p className="mb-6 max-w-[48ch] font-bold">
          {user.is_anonymous
            ? "You're using a guest account here. Signing in replaces it, and its projects can't be opened again."
            : `You're signed in here as ${user.email}. Continuing may switch to another account.`}
        </p>
      )}
      <form action="/auth/confirm" method="post">
        <input type="hidden" name="token_hash" value={token_hash} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="next" value={next} />
        <button type="submit" className="btn-primary">
          Sign in
        </button>
      </form>
    </Sheet>
  );
}
