import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Sheet } from "@/components/sheet";
import { getUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Finish signing in", robots: { index: false }, referrer: "no-referrer" };

/** Where the link in our sign-in email leads. See src/app/auth/confirm/route.ts for why it asks. */
export default async function SignInLinkPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { token_hash = "", type = "", next = "" } = await searchParams;
  if (!token_hash || !type) redirect(`/login?error=link&next=${encodeURIComponent(next)}`);
  const { user } = await getUser();
  const addsAddress = type === "email_change";

  return (
    <Sheet figure={0} title="One more step" intro="Press the button to finish signing in on this device.">
      {user && (
        <p className="mb-6 max-w-[48ch] font-bold [overflow-wrap:anywhere]">
          {!user.is_anonymous
            ? `You're signed in here as ${user.email}. Continuing may switch to another account.`
            : addsAddress
              ? "You're using a guest account here. This adds your address to it, and its projects stay."
              : "You're using a guest account here. Signing in replaces it, and its projects can't be opened again."}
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
      <p className="mt-6 max-w-[48ch]">
        You&apos;ll be signed in on this device only. If you were writing on another one, ask for a link there and open it there: words that
        aren&apos;t saved yet are kept in that browser.
      </p>
    </Sheet>
  );
}
