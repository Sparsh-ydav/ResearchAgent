"use server";

import { createClient as createStandaloneClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { publicEnv, serverEnv } from "@/lib/env";
import { friendlyDbError } from "@/lib/errors";
import { sameTitle } from "@/lib/projects";
import { deleteFiles } from "@/lib/supabase/files";
import {
  inviteUrl,
  isValidEmail,
  normalizeEmail,
  parseProjectInput,
  type FieldErrors,
  type ProjectInput,
} from "@/lib/validation";

export type ProjectFormState = { errors?: FieldErrors<ProjectInput>; error?: string; saved?: boolean };

export async function createProject(_prev: ProjectFormState, form: FormData): Promise<ProjectFormState> {
  const parsed = parseProjectInput(form);
  if (!parsed.ok) return { errors: parsed.errors };

  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const { data, error } = await supabase.rpc("create_project", {
    p_title: parsed.value.title,
    p_description: parsed.value.description,
    p_deadline: parsed.value.deadline,
    p_citation_style: parsed.value.citation_style,
  });
  if (error || !data) return { error: friendlyDbError(error, "We couldn't create the project. Please try again.") };

  revalidatePath("/projects");
  redirect(`/projects/${data}`);
}

export async function updateProject(
  projectId: string,
  _prev: ProjectFormState,
  form: FormData,
): Promise<ProjectFormState> {
  // A deadline that has passed may stay as it is.
  const parsed = parseProjectInput(form, new Date(), String(form.get("deadline_was") ?? ""));
  if (!parsed.ok) return { errors: parsed.errors };

  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  // RLS limits this to professors on the project; a student's update matches zero rows.
  const { data, error } = await supabase
    .from("projects")
    .update(parsed.value)
    .eq("id", projectId)
    .select("id");
  if (error) return { error: friendlyDbError(error, "We couldn't save the settings. Please try again.") };
  if (!data?.length) return { error: "Only a professor on this project can change its settings." };

  revalidatePath(`/projects/${projectId}`, "layout");
  return { saved: true };
}

export type InviteState = { error?: string; link?: string; email?: string; emailed?: boolean; emailSkipped?: boolean };

export async function createInvite(projectId: string, _prev: InviteState, form: FormData): Promise<InviteState> {
  const email = normalizeEmail(form.get("email"));
  if (!isValidEmail(email)) return { error: "Enter a valid email address." };

  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const { data, error } = await supabase.rpc("create_invite", { p_project_id: projectId, p_email: email });
  const row = data?.[0];
  if (error || !row) return { error: friendlyDbError(error, "We couldn't create the invite. Please try again.") };

  const link = inviteUrl(publicEnv.siteUrl(), row.token);

  // A guest hasn't proven who they are, so this site won't email strangers for them.
  if (user.is_anonymous || !serverEnv.inviteEmailsEnabled()) {
    revalidatePath(`/projects/${projectId}`, "layout");
    return { link, email, emailed: false, emailSkipped: true };
  }

  // Email the student a magic link that signs them in and lands on the invite page. A standalone
  // client keeps this from touching the professor's own session cookies.
  const mailer = createStandaloneClient(publicEnv.supabaseUrl(), publicEnv.supabaseKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: mailError } = await mailer.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: link, shouldCreateUser: true },
  });

  revalidatePath(`/projects/${projectId}`, "layout");
  return { link, email, emailed: !mailError };
}

export async function cancelInvite(projectId: string, inviteId: string): Promise<{ error?: string }> {
  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  const { error } = await supabase.rpc("cancel_invite", { p_invite_id: inviteId });
  if (error) return { error: friendlyDbError(error, "We couldn't cancel the invite. Please try again.") };
  revalidatePath(`/projects/${projectId}`, "layout");
  return {};
}

const EXPIRED = "Your session has expired. Sign in again.";

export type Outcome = { error?: string };

/** Hides a project from everyone. `typed` is its title, asked for when other people are on it. */
export async function deleteProject(projectId: string, _prev: Outcome, form: FormData): Promise<Outcome> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };

  const [project, members] = await Promise.all([
    supabase.from("projects").select("title").eq("id", projectId).maybeSingle(),
    supabase.from("project_members").select("user_id").eq("project_id", projectId).neq("user_id", user.id),
  ]);
  if (project.error || members.error) return { error: "We couldn't delete the project. Please try again." };
  if (project.data && members.data.length && !sameTitle(String(form.get("typed") ?? ""), project.data.title)) {
    return { error: "That isn't the title yet. Type it as it is written above." };
  }

  const { error } = await supabase.rpc("delete_project", { p_project_id: projectId });
  if (error) return { error: friendlyDbError(error, "We couldn't delete the project. Please try again.") };
  revalidatePath("/projects", "layout");
  redirect(`/projects?deleted=${projectId}`);
}

export async function restoreProject(projectId: string): Promise<Outcome> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("restore_project", { p_project_id: projectId });
  if (error) return { error: friendlyDbError(error, "We couldn't restore the project. Please try again.") };
  revalidatePath("/projects", "layout");
  redirect(`/projects?restored=${projectId}`);
}

/** Destroys a deleted project that nobody else has ever worked in, with its files. */
export async function removeProject(projectId: string, title: string, _prev: Outcome, form: FormData): Promise<Outcome> {
  if (!sameTitle(String(form.get("typed") ?? ""), title)) return { error: "That isn't the title yet. Type it as it is written above." };
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { data: files, error } = await supabase.rpc("remove_project", { p_project_id: projectId });
  if (error) return { error: friendlyDbError(error, "We couldn't remove the project. Please try again.") };
  await deleteFiles(files ?? []);
  revalidatePath("/projects", "layout");
  redirect("/projects/deleted?removed=1");
}

/** Destroys someone's own practice project. There is nothing in it to keep a record for. */
export async function endPractice(projectId: string): Promise<Outcome> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { data: files, error } = await supabase.rpc("end_practice", { p_project_id: projectId });
  if (error) return { error: friendlyDbError(error, "We couldn't delete the practice project. Please try again.") };
  await deleteFiles(files ?? []);
  revalidatePath("/projects", "layout");
  redirect("/projects?practice=ended");
}

/** Takes a student off a project: themselves, or by its professor. */
export async function removeMember(projectId: string, userId: string, leaving: boolean): Promise<Outcome> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("remove_member", { p_project_id: projectId, p_user_id: userId });
  if (error) return { error: friendlyDbError(error, leaving ? "We couldn't take you off the project. Please try again." : "We couldn't remove them. Please try again.") };
  revalidatePath("/projects", "layout");
  redirect(leaving ? "/projects?left=1" : `/projects/${projectId}/settings?removed=${userId}`);
}
