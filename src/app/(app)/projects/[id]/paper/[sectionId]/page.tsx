import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { aiConfigured } from "@/lib/ai/suggest";
import { SectionWorkspace } from "@/components/editor/section-workspace";
import { titleSize } from "@/components/sheet";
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
  if (!user) redirect("/login");

  // RLS returns nothing for non-members, so they get the same 404 as a missing section.
  const [projectRow, sectionRow, memberRows] = await Promise.all([
    supabase.from("projects").select("title").eq("id", id).maybeSingle(),
    supabase
      .from("sections")
      .select("id, title, status, version, content, word_count, last_edited_at, last_edited_by")
      .eq("id", sectionId)
      .eq("project_id", id)
      .maybeSingle(),
    supabase.from("project_members").select("role, user_id, users(display_name, email)").eq("project_id", id),
  ]);
  const [project, section, members] = [rows(projectRow), rows(sectionRow), rows(memberRows)];
  if (!project || !section) notFound();

  const access = !aiConfigured() ? "unavailable" : user.is_anonymous ? "guest" : "ready";

  return (
    <>
      <div className="px-(--edge) pb-8 pt-6">
        <Link href={`/projects/${id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4 [overflow-wrap:anywhere] hover:text-blue">
          {project.title}
        </Link>
        <h1 className="giant workspace-title mt-3" data-long={titleSize(section.title)}>
          {section.title}
        </h1>
      </div>
      <SectionWorkspace
        key={section.id}
        projectId={id}
        section={section}
        members={(members ?? []).map((m) => ({ user_id: m.user_id, name: memberName(m.users) }))}
        userId={user.id}
        isProfessor={members?.find((m) => m.user_id === user.id)?.role !== "student"}
        access={access}
      />
    </>
  );
}
