import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { aiConfigured } from "@/lib/ai/suggest";
import { SectionWorkspace } from "@/components/editor/section-workspace";
import { ProjectNav } from "@/components/project-nav";
import { countUnread } from "@/lib/comments";
import { memberName } from "@/lib/sections";
import { getUser, rows } from "@/lib/supabase/server";

type Params = { params: Promise<{ id: string; sectionId: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { sectionId } = await params;
  if (!UUID.test(sectionId)) return { title: "Section" };
  const { supabase } = await getUser();
  const { data } = await supabase.from("sections").select("title").eq("id", sectionId).maybeSingle();
  return { title: data?.title ?? "Section" };
}

export default async function SectionPage({ params }: Params) {
  const { id, sectionId } = await params;
  if (!UUID.test(id) || !UUID.test(sectionId)) notFound();

  const { supabase, user } = await getUser();
  if (!user) redirect(`/login?next=/projects/${id}/paper/${sectionId}`);

  // RLS returns nothing for non-members, so they get the same 404 as a missing section.
  const [projectRow, sectionRow, sectionRows, memberRows, { data: unread }, { data: waiting }] = await Promise.all([
    supabase.from("projects").select("title").eq("id", id).maybeSingle(),
    supabase
      .from("sections")
      .select("id, version, content")
      .eq("id", sectionId)
      .eq("project_id", id)
      .maybeSingle(),
    supabase
      .from("sections")
      .select("id, title, status, word_count, word_goal, last_edited_at, last_edited_by")
      .eq("project_id", id)
      .order("position"),
    supabase.from("project_members").select("role, user_id, users(display_name, email)").eq("project_id", id),
    supabase.rpc("unread_comments"),
    supabase.rpc("waiting_for_me"),
  ]);
  const [project, section, sections, members] = [rows(projectRow), rows(sectionRow), rows(sectionRows), rows(memberRows)];
  if (!project || !section || !sections?.some((s) => s.id === sectionId)) notFound();
  const isProfessor = members?.find((m) => m.user_id === user.id)?.role !== "student";

  const access = !aiConfigured() ? "unavailable" : user.is_anonymous ? "guest" : "ready";

  return (
    <>
      <ProjectNav
        projectId={id}
        isProfessor={isProfessor}
        current="paper"
        sourcesWaiting={waiting?.find((w) => w.project_id === id && w.kind === "source")?.waiting ?? 0}
      />
      <SectionWorkspace
        key={section.id}
        projectId={id}
        projectTitle={project.title}
        section={section}
        sections={sections}
        unread={countUnread(unread ?? [], "section_id")}
        members={(members ?? []).map((m) => ({ user_id: m.user_id, name: memberName(m.users) }))}
        userId={user.id}
        isProfessor={isProfessor}
        access={access}
      />
    </>
  );
}
