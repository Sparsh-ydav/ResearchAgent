import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Done } from "./done";
import { Sheet } from "@/components/sheet";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/redirect";
import { getUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Signed in", robots: { index: false } };

/** Where the link leads when it was asked for from a page that is still open, waiting for this. */
export default async function DonePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const path = safeNextPath((await searchParams).next, publicEnv.siteUrl());
  const next = path.startsWith("/login") ? "/projects" : path;
  const { user } = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return (
    <Sheet figure={0} title="You’re signed in">
      <Done next={next} userId={user.id} />
    </Sheet>
  );
}
