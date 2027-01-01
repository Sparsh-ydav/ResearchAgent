import { notFound, redirect } from "next/navigation";
import { memberName } from "@/lib/sections";
import { getUser, rows } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What every page of a project needs. RLS returns nothing to others, so they get the same 404 as for a missing project. */
export async function openProject(params: Promise<{ id: string }>) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { supabase, user } = await getUser();
  if (!user) redirect(`/login?next=/projects/${id}`);

  const [projectRow, memberRows, { data: waiting }] = await Promise.all([
    supabase.from("projects").select("*").eq("id", id).maybeSingle(),
    supabase.from("project_members").select("role, joined_at, user_id, users(display_name, email)").eq("project_id", id).order("joined_at"),
    supabase.rpc("waiting_for_me"),
  ]);
  const project = rows(projectRow);
  const members = (rows(memberRows) ?? []).map((m) => ({ id: m.user_id, role: m.role, joined_at: m.joined_at, name: memberName(m.users), email: m.users?.email ?? null }));
  const me = members.find((m) => m.id === user.id);
  if (!project || !me) notFound();

  const mine = (waiting ?? []).filter((w) => w.project_id === id);
  return {
    supabase,
    user,
    project,
    members,
    role: me.role,
    isProfessor: me.role === "professor",
    waiting: mine,
    sourcesWaiting: mine.find((w) => w.kind === "source")?.waiting ?? 0,
  };
}
export type OpenProject = Awaited<ReturnType<typeof openProject>>;
export type ProjectMember = OpenProject["members"][number];
