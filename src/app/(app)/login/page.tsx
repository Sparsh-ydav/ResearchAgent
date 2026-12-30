import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "./login-form";
import { Sheet } from "@/components/sheet";
import { getUser } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/redirect";
import { signInRequired } from "@/lib/auth-mode";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  link: "That sign-in link has expired, was already used, or was opened in a different browser. Request a new one below.",
  guest: "We couldn’t open a guest account just now. Try again in a while, or sign in with your email.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const { user } = await getUser();
  // Guests may still sign in with email; only real accounts skip this page.
  if (user && !user.is_anonymous) redirect(safeNextPath(next, publicEnv.siteUrl()));

  return (
    <Sheet figure={0} title="Sign in" intro="We’ll email you a one-time link. No password needed.">
      {error && ERRORS[error] && (
        <p role="alert" className="mb-6 font-bold text-red-800">
          {ERRORS[error]}
        </p>
      )}
      <LoginForm next={next} />
      {!signInRequired() && (
        <div className="mt-8 border-t-2 border-ink pt-6">
          <p className="mb-4 max-w-[48ch]">
            Just looking? A guest account lives in this browser only, and can create projects but not accept invites.
          </p>
          {/* A full page load, so the shared header picks up the new guest account. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/projects" className="btn-outline">
            Use as guest
          </a>
        </div>
      )}
    </Sheet>
  );
}
