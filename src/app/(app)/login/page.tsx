import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "./login-form";
import { Sheet } from "@/components/sheet";
import { getUser } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/redirect";

export const metadata: Metadata = { title: "Sign in" };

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
        {error === "link" && (
          <p role="alert" className="mb-6 font-bold text-red-800">
            That sign-in link has expired, was already used, or was opened in a different browser. Request a new one below.
          </p>
        )}
        <LoginForm next={next} />
    </Sheet>
  );
}
