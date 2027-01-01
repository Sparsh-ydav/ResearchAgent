import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { Preview } from "./preview";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("sections").select("id, title, word_goal").eq("project_id", id).order("position");
  return <Preview projectId={id} sections={data ?? []} />;
}
