"use client";

import { useEffect, useState } from "react";
import { clientLater } from "@/lib/supabase/later";
import { hasEnded } from "@/lib/supabase/session";
import type { UsualRole } from "@/lib/usual-role";

let opening: Promise<boolean> | null = null;

/**
 * Once per page load, even if React starts the effect twice. An existing session is kept, also when
 * it can't be checked just now: a new account would overwrite the only key to the old one.
 */
function openOnce(role: UsualRole | null) {
  return (opening ??= (async () => {
    const { auth } = await clientLater();
    const { data, error: unsure } = await auth.getSession();
    if (data.session) return true;
    if (unsure && !hasEnded(unsure)) return false;
    const { error } = await auth.signInAnonymously(role ? { options: { data: { usual_role: role } } } : undefined);
    if (error) console.error("Couldn't open a guest account:", error.message);
    else await fetch("/auth/keep", { method: "POST" }).catch(() => {});
    return !error;
  })().catch(() => false));
}

/**
 * Opens the account from the visitor's own browser. Supabase limits new guests per network, so doing
 * this on our server would count every visitor as one, and crawlers would each get an account.
 */
export function OpenGuest({ next }: { next: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    openOnce(next === "/practice" ? "student" : null).then((ok) => {
      if (ok) window.location.replace(next);
      else setFailed(true);
    });
  }, [next]);

  if (!failed) {
    return (
      <>
        <p role="status">Opening a guest account in this browser…</p>
        <noscript>
          <p className="mt-4 font-bold">ResearchMate needs JavaScript. Turn it on and reload this page.</p>
        </noscript>
      </>
    );
  }
  return (
    <>
      <p role="alert" className="mb-6 max-w-[48ch]">
        We couldn&apos;t open a guest account just now. Many people may be joining from your network. Try again in a few minutes,
        or sign in with your email.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
          Try again
        </button>
        <a href={`/login?next=${encodeURIComponent(next)}`} className="btn-outline">
          Sign in with email
        </a>
      </div>
    </>
  );
}
