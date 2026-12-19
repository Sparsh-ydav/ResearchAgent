import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const { data: memberships, error } = await supabase
    .from("project_members")
    .select("role, projects(id, title, deadline, citation_style)")
    .eq("user_id", user.id)
    .order("joined_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Your projects</h1>
        <Link href="/projects/new" className="btn-primary">
          New project
        </Link>
      </div>

      {error && (
        <p role="alert" className="text-red-800">
          We couldn&apos;t load your projects. Refresh to try again.
        </p>
      )}

      {memberships && memberships.length === 0 && (
        <div className="card text-slate-700">
          <p>You&apos;re not on any projects yet.</p>
          <p className="mt-2">
            Supervising? Create a project and invite your student. Writing? Ask your supervisor for an invite link.
          </p>
        </div>
      )}

      {memberships && memberships.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2" aria-label="Projects">
          {memberships.map(
            (m) =>
              m.projects && (
                <li key={m.projects.id} className="card">
                  <h2 className="text-lg font-semibold">
                    <Link href={`/projects/${m.projects.id}`} className="underline-offset-2 hover:underline">
                      {m.projects.title}
                    </Link>
                  </h2>
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm text-slate-700">
                    <dt className="font-medium">Your role</dt>
                    <dd className="capitalize">{m.role}</dd>
                    <dt className="font-medium">Deadline</dt>
                    <dd>{m.projects.deadline ? formatDate(m.projects.deadline) : "None set"}</dd>
                    <dt className="font-medium">Citation style</dt>
                    <dd>{CITATION_STYLE_LABELS[m.projects.citation_style]}</dd>
                  </dl>
                </li>
              ),
          )}
        </ul>
      )}
    </div>
  );
}
