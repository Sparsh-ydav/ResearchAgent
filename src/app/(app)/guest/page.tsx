import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OpenGuest } from "./open-guest";
import { Sheet } from "@/components/sheet";
import { signInRequired } from "@/lib/auth-mode";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/redirect";

export const metadata: Metadata = { title: "Opening a guest account", robots: { index: false } };

/** Visitors without an account pass through here on their way to a page that needs one. */
export default async function GuestPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNextPath((await searchParams).next, publicEnv.siteUrl());
  if (signInRequired()) redirect(`/login?next=${encodeURIComponent(next)}`);
  return (
    <Sheet figure={0} title="One moment">
      <OpenGuest next={next.startsWith("/guest") ? "/projects" : next} />
    </Sheet>
  );
}
