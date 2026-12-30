import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { formatDate } from "@/lib/format";
import { Mark, MarkWall, markForId, paletteVars } from "@/components/superui/proof-marks";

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
    <div className="su relative isolate grow overflow-hidden" style={paletteVars("query")}>
      <div className="absolute inset-0 -z-10" aria-hidden="true">
        <MarkWall name="query" cell={150} variant="tone" />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 px-4 pt-8 lg:px-8 lg:pt-10">
        <h1 className="su-giant text-[14.5vw] lg:text-[calc(var(--u)*9.6)]">
          <span className="sr-only">Your </span>projects
        </h1>
        <Link href="/projects/new" className="btn-primary mb-2 min-h-14 px-8 text-lg max-sm:w-full">
          New project
        </Link>
      </div>

      <div className="px-4 pb-16 pt-6 lg:px-8">
        {error && (
          <p role="alert" className="card max-w-xl font-bold text-red-800">
            We couldn&apos;t load your projects. Refresh to try again.
          </p>
        )}

        {memberships && memberships.length === 0 && (
          <div className="card su-ear max-w-2xl">
            <Mark name="caret" className="size-16" />
            <p className="mt-4 text-2xl font-bold">You&apos;re not on any projects yet.</p>
            <p className="mt-3 max-w-[50ch] text-lg">
              Supervising? Create a project and invite your student. Writing? Ask your supervisor for an invite link.
            </p>
          </div>
        )}

        {memberships && memberships.length > 0 && (
          <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3" aria-label="Projects">
            {memberships.map(({ role, projects: p }) => {
              if (!p) return null;
              const mark = markForId(p.id);
              return (
                <li
                  key={p.id}
                  style={paletteVars(mark)}
                  className="su-spine group relative flex flex-col overflow-hidden bg-ground text-ink focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-ink"
                >
                  <div className="relative h-44 overflow-hidden" aria-hidden="true">
                    <div className="su-spine-art h-full w-[calc(100%+24px)]">
                      <MarkWall name={mark} cell={74} />
                    </div>
                  </div>
                  <h2 className="su-giant grow px-5 pb-6 pt-5 text-[30px] leading-[0.98] [overflow-wrap:anywhere]">
                    {/* The link covers the whole card. */}
                    <Link href={`/projects/${p.id}`} className="outline-none! after:absolute after:inset-0">
                      {p.title}
                    </Link>
                  </h2>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 bg-stock px-5 py-4 text-base">
                    <dt className="font-bold">Your role</dt>
                    <dd className="capitalize">{role}</dd>
                    <dt className="font-bold">Deadline</dt>
                    <dd>{p.deadline ? formatDate(p.deadline) : "None set"}</dd>
                    <dt className="font-bold">Citation style</dt>
                    <dd>{CITATION_STYLE_LABELS[p.citation_style]}</dd>
                  </dl>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
