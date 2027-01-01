import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { rows } from "@/lib/supabase/server";
import { limitDepth } from "@/lib/viva/paper";
import type { MemberPaper, PaperPerson } from "./paper";

type Client = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Students who have left, but whose words are in the paper. */
async function formerAuthors(supabase: Client, projectId: string, members: Set<string>): Promise<PaperPerson[]> {
  const left = new Map(
    (rows(await supabase.from("activity_log").select("entity_id, created_at").eq("project_id", projectId).in("event_type", ["member.left", "member.removed"]).order("id")) ?? [])
      .filter(({ entity_id }) => UUID.test(entity_id) && !members.has(entity_id))
      .map(({ entity_id, created_at }) => [entity_id, created_at]),
  );
  if (!left.size) return [];
  const [people, ...edits] = await Promise.all([
    supabase.from("users").select("id, display_name, email").in("id", [...left.keys()]),
    ...[...left.keys()].map((id) => supabase.from("activity_log").select("actor_id").eq("project_id", projectId).eq("actor_id", id).eq("event_type", "section.edited").limit(1)),
  ]);
  const wrote = new Set(edits.flatMap((edit) => rows(edit) ?? []).map(({ actor_id }) => actor_id));
  return (rows(people) ?? [])
    .filter(({ id }) => wrote.has(id))
    .map(({ id, display_name, email }) => ({ id, name: display_name, email, role: "student", left_at: left.get(id) }));
}

/**
 * The paper as it is stored now, read with the member's own access. Null for everyone else: row
 * level security shows them nothing.
 */
export async function loadPaper(supabase: Client, projectId: string, userId: string): Promise<MemberPaper | null> {
  if (!UUID.test(projectId)) return null;
  const [projectRow, memberRows, sectionRows, sourceRows] = await Promise.all([
    supabase.from("projects").select("id, title, citation_style").eq("id", projectId).maybeSingle(),
    supabase.from("project_members").select("role, user_id, users(display_name, email)").eq("project_id", projectId).order("joined_at"),
    supabase.from("sections").select("id, title, content, status, word_count, last_edited_at").eq("project_id", projectId).order("position"),
    supabase
      .from("sources")
      .select("id, kind, title, authors, year, link, status, withdrawn_at")
      .eq("project_id", projectId)
      .order("created_at")
      .order("id"),
  ]);
  const project = rows(projectRow);
  const members = rows(memberRows) ?? [];
  const role = members.find((m) => m.user_id === userId)?.role;
  if (!project || !role) return null;

  return {
    generated_at: new Date().toISOString(),
    project,
    role,
    people: [
      ...members.map((m) => ({ id: m.user_id, name: m.users?.display_name ?? "", email: m.users?.email ?? null, role: m.role })),
      ...(await formerAuthors(supabase, projectId, new Set(members.map((m) => m.user_id)))),
    ],
    sections: (rows(sectionRows) ?? []).map((s) => ({ ...s, content: limitDepth(s.content) })),
    sources: rows(sourceRows) ?? [],
  };
}
