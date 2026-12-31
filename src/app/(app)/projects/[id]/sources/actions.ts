"use server";

import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/errors";
import { parseReviewInput, parseSourceInput, type ReviewInput, type SourceErrors } from "@/lib/sources";
import type { FieldErrors } from "@/lib/validation";

export type AddSourceState = { errors?: SourceErrors; error?: string; added?: string };

/** `form` holds the details only. The browser has already put a PDF in Storage, at `file_path`. */
export async function addSource(projectId: string, form: FormData): Promise<AddSourceState> {
  const parsed = parseSourceInput(form);
  if (!parsed.ok) return { errors: parsed.errors };

  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const { kind, title, authors, year, link } = parsed.value;
  const filePath = form.get("file_path");
  const { error } = await supabase.rpc("add_source", {
    p_project_id: projectId,
    p_kind: kind,
    p_title: title,
    p_authors: authors,
    p_year: year,
    p_link: link,
    p_file_path: kind === "pdf" && typeof filePath === "string" ? filePath : null,
  });
  if (error) return { error: friendlyDbError(error, "We couldn't add the source. Please try again.") };

  revalidatePath(`/projects/${projectId}/sources`);
  return { added: title };
}

/** Changes a source's details. It then needs a new review. */
export async function editSource(projectId: string, sourceId: string, form: FormData): Promise<AddSourceState> {
  const parsed = parseSourceInput(form);
  if (!parsed.ok) return { errors: parsed.errors };
  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  const { title, authors, year, link } = parsed.value;
  const { error } = await supabase.rpc("edit_source", { p_source_id: sourceId, p_title: title, p_authors: authors, p_year: year, p_link: link });
  if (error) return { error: friendlyDbError(error, "We couldn't save the changes. Please try again.") };
  revalidatePath(`/projects/${projectId}/sources`);
  return { added: title };
}

/** Takes a source out of the reference list, or puts it back. */
export async function withdrawSource(projectId: string, sourceId: string, withdrawn: boolean): Promise<{ error?: string }> {
  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  const { error } = await supabase.rpc("withdraw_source", { p_source_id: sourceId, p_withdrawn: withdrawn });
  if (error) return { error: friendlyDbError(error, "We couldn't change the source. Please try again.") };
  revalidatePath(`/projects/${projectId}/sources`);
  return {};
}

export type ReviewState = { errors?: FieldErrors<ReviewInput>; error?: string; saved?: boolean };

export async function reviewSource(projectId: string, sourceId: string, form: FormData): Promise<ReviewState> {
  const parsed = parseReviewInput(form);
  if (!parsed.ok) return { errors: parsed.errors };

  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const { error } = await supabase.rpc("review_source", {
    p_source_id: sourceId,
    p_status: parsed.value.status,
    p_note: parsed.value.note,
  });
  if (error) return { error: friendlyDbError(error, "We couldn't save the review. Please try again.") };

  revalidatePath(`/projects/${projectId}/sources`);
  return { saved: true };
}
