import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "./login-form";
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
    <div className="mx-auto max-w-md">
      <div className="card">
        <h1 className="text-2xl font-bold">Sign in to ResearchMate</h1>
        <p className="mt-2 text-sm text-slate-700">
          We&apos;ll email you a one-time link. No password needed.
        </p>
        {error === "link" && (
          <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
            That sign-in link is invalid or has expired. Request a new one below.
          </p>
        )}
        <div className="mt-6">
          <LoginForm next={next} />
        </div>
      </div>
    </div>
  );
}
