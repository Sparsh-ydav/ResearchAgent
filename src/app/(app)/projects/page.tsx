import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { formatDate } from "@/lib/format";
import { ProjectUnread, UnreadProjects } from "@/components/unread";
import { countUnread } from "@/lib/comments";
import { waitingSummary } from "@/lib/sections";
import { FigureImage } from "@/components/site/cursor-figure";
import { figureForId } from "@/components/site/figures";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  const [{ data: memberships, error }, { data: unread }, { data: waiting }] = await Promise.all([
    supabase
      .from("project_members")
      .select("role, projects(id, title, deadline, citation_style)")
      .eq("user_id", user.id)
      .order("joined_at", { ascending: false }),
    supabase.rpc("unread_comments"),
    supabase.rpc("waiting_for_me"),
  ]);

  return (
    <div className="sheet grow">
      {memberships?.length === 0 && <FigureImage kind={6} size="large" className="sheet-figure" />}
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
        <h1 className="giant sheet-title">Your projects</h1>
        <Link href="/projects/new" className="btn-primary min-h-14 px-7 text-xl">
          New project
        </Link>
      </div>

      {error && (
        <p role="alert" className="mt-10 font-bold text-red-800">
          We couldn&apos;t load your projects. Refresh to try again.
        </p>
      )}

      {memberships?.length === 0 && (
        <div className="sheet-work pb-6">
          <p className="font-display text-3xl leading-tight">Nothing here to defend yet.</p>
          <p className="mt-4 max-w-[48ch]">
            Supervising? Create a project and invite your student. Writing? Ask your supervisor for an invite link.
          </p>
        </div>
      )}

      {memberships && memberships.length > 0 && (
        <UnreadProjects projectIds={memberships.flatMap(({ projects: p }) => p?.id ?? [])} initial={countUnread(unread ?? [], "project_id")}>
          <ul className="mt-12" aria-label="Projects">
            {memberships.map(
              ({ role, projects: p }) =>
                p && (
                  <li key={p.id} className="toc-row">
                    <FigureImage {...figureForId(p.id)} size="small" />
                    <h2 className="min-w-0 font-display text-[clamp(25px,calc(var(--u)*2.9),52px)] font-bold leading-[1.02] tracking-[-0.035em] [overflow-wrap:anywhere]">
                      <Link href={`/projects/${p.id}`} className="hover:text-blue">
                        {p.title}
                      </Link>
                    </h2>
                    <p className="text-base leading-normal">
                      <strong className="capitalize">{role}</strong>
                      <br />
                      {p.deadline ? `Due ${formatDate(p.deadline)}` : "No deadline"}
                      <br />
                      {CITATION_STYLE_LABELS[p.citation_style]}
                      <br />
                      <ProjectUnread projectId={p.id} />
                      {waitingSummary(waiting ?? [], p.id) && <strong className="block">{waitingSummary(waiting ?? [], p.id)}</strong>}
                    </p>
                  </li>
                ),
            )}
          </ul>
        </UnreadProjects>
      )}
    </div>
  );
}
