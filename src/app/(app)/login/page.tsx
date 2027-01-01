import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/link";
import { LoginForm } from "./login-form";
import { Sheet } from "@/components/sheet";
import { getUser } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { cameFrom, safeNextPath } from "@/lib/redirect";
import { signInRequired } from "@/lib/auth-mode";
import { usualRole } from "@/lib/usual-role";

export const metadata: Metadata = { title: "Sign in" };

/** Why a link from an email didn't work. Set by src/app/auth/confirm/route.ts. */
const LINK_PROBLEMS: Record<string, string> = {
  link: "That sign-in link has expired or was already used. Ask for a new one below.",
  browser: "That link was asked for in another browser, or on another device, and only works there. Go back to that one, or ask for a new link here.",
  later: "We couldn't check your link just now. Open it again in a minute, or ask for a new one below.",
};

/** What the button that leads on is called. */
function onward(next: string): string {
  if (/^\/projects(\?|$)/.test(next)) return "Go to your projects";
  return next.startsWith("/invite/") ? "Go to your invite" : "Go back to your page";
}

type Search = { next?: string; error?: string; out?: string; closed?: string };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { next: wanted, error = "", out, closed } = await searchParams;
  const { user } = await getUser();
  const site = publicEnv.siteUrl();
  // Someone else may sign in next, so signing out doesn't lead back to the page it was done on.
  const from = out || closed ? null : cameFrom((await headers()).get("referer"), site);
  const path = safeNextPath(wanted || from, site);
  const next = /^\/(login|guest)(\/|\?|$)/.test(path) && !path.startsWith("/login/done") ? "/projects" : path;
  const toInvite = next.startsWith("/invite/");

  if (user && !user.is_anonymous) {
    return (
      <Sheet figure={0} title="Signed in">
        <div className="space-y-6">
          <p className="max-w-[48ch] [overflow-wrap:anywhere]">
            {LINK_PROBLEMS[error] && "That link can't be used any more, but you don't need it. "}
            You are signed in here as <strong>{user.email}</strong>.
          </p>
          {/* A full page load, so that nothing from before signing in is left. */}
          <a href={next} className="btn-primary">
            {onward(next)}
          </a>
          <form action="/auth/signout" method="post" className="border-t-2 border-ink pt-4">
            <p className="max-w-[48ch]">Not you, or want to use another address?</p>
            <input type="hidden" name="next" value={toInvite ? next : ""} />
            <button type="submit" className="btn-secondary">
              Sign out and use another account
            </button>
          </form>
        </div>
      </Sheet>
    );
  }

  let notice: React.ReactNode = null;
  if (LINK_PROBLEMS[error]) notice = <p role="alert" className="font-bold text-red-800">{LINK_PROBLEMS[error]}</p>;
  else if (error === "session" && !user) {
    notice = (
      <div role="alert">
        <p className="font-bold">Your session has ended. Sign in again to get back to your work.</p>
        <p className="mt-2">
          You&apos;ll return to the page you were on. Edits that weren&apos;t saved yet are kept in this browser, and are saved when you open that
          section again. If you were a guest, that account can&apos;t be opened again.
        </p>
      </div>
    );
  } else if (closed) notice = <p role="status" className="font-bold">Your account is closed, and you&apos;re signed out.</p>;
  else if (out) notice = <p role="status" className="font-bold">You&apos;re signed out.</p>;

  return (
    <Sheet
      figure={0}
      title="Sign in"
      intro={toInvite ? "Sign in with the address your invite was sent to. We’ll email you a one-time link that leads back to the invite." : "We’ll email you a one-time link. No password needed."}
    >
      {notice && <div className="mb-6 max-w-[56ch]">{notice}</div>}
      {user?.is_anonymous && (
        <p className="mb-6 max-w-[48ch]">
          Your guest projects come with you. The exception is an address that already has an account here: signing in then
          switches to that account, and the guest projects stay behind.
        </p>
      )}
      <LoginForm next={next} canRemember askRole={toInvite ? "student" : (usualRole(user) ?? "unknown")} />
      {!signInRequired() && !user && !toInvite && (
        <div className="mt-10 border-t-2 border-ink pt-8">
          <p className="mb-5 max-w-[48ch]">
            Just looking? A guest account lives in this browser only. Write in a practice paper as a student, or look around as a professor.
          </p>
          <div className="ways-in">
            {/* Full page loads, so the shared header picks up the new guest account. */}
            <a href="/practice" className="btn-outline">
              Try as a student (guest)
            </a>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/projects" className="btn-outline">
              Use as a professor (guest)
            </a>
          </div>
        </div>
      )}
      <p className="mt-8 text-base">
        <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-4">
          What we store about you
        </Link>
      </p>
    </Sheet>
  );
}
