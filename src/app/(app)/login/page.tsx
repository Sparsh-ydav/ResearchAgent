import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "./login-form";
import { WallPage } from "@/components/wall-page";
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
    <WallPage mark="caret" title="Sign in" intro="We’ll email you a one-time link. No password needed.">
        {error === "link" && (
          <p role="alert" className="mb-6 bg-red-50 px-3 py-2 text-base font-bold text-red-900">
            That sign-in link is invalid or has expired. Request a new one below.
          </p>
        )}
        <LoginForm next={next} />
    </WallPage>
  );
}
