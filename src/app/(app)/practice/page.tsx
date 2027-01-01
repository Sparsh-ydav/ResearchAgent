import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Sheet } from "@/components/sheet";
import Link from "@/components/link";
import { getUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Practice project", robots: { index: false } };

/** Opens the visitor's practice project. They only ever have one, so coming here twice is harmless. */
export default async function PracticePage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login?next=/practice");
  const { data, error } = await supabase.rpc("start_practice");
  if (data) redirect(`/projects/${data}`);

  console.error("Couldn't open a practice project:", error?.message);
  return (
    <Sheet figure={1} title="Not just now">
      <p role="alert" className="mb-6 max-w-[48ch]">
        We couldn&apos;t open a practice project. Nothing of yours is affected. Please try again in a minute.
      </p>
      <div className="flex flex-wrap gap-3">
        {/* A full page load, to ask again. */}
        <a href="/practice" className="btn-primary">
          Try again
        </a>
        <Link href="/projects" className="btn-outline">
          Your projects
        </Link>
      </div>
    </Sheet>
  );
}
