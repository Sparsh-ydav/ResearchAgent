"use server";

import type { Json, SectionStatus } from "@/lib/database.types";
import { friendlyDbError } from "@/lib/errors";
import { MAX_TITLE } from "@/lib/sections";
import { getUser } from "@/lib/supabase/server";
import { sameJson } from "@/lib/sync/json";
import { PaperError, applySteps, checkDoc, parseDoc } from "@/lib/sync/schema";
import type { SaveResult } from "@/lib/sync/session";
import { replay, stepFetcher } from "@/lib/sync/steps";

const EXPIRED = "Your session has expired. Sign in again.";

export type ActionResult = { error?: string };

type Client = Awaited<ReturnType<typeof getUser>>["supabase"];
type Saved = PromiseLike<{ data: { status: "saved" | "conflict"; version: number } | null; error: { message: string; code: string } | null }>;

/**
 * Applies steps made on `version` to the stored text and hands both to `store`, which calls the
 * database. The database refuses them if the section has moved on.
 */
async function applyAndStore(sectionId: string, version: number, steps: Json[], store: (supabase: Client, content: Json) => Saved): Promise<SaveResult> {
  const { supabase, user } = await getUser();
  if (!user) return { status: "refused", message: EXPIRED };

  const { data: section, error: readError } = await supabase.from("sections").select("version, content").eq("id", sectionId).maybeSingle();
  if (readError) return { status: "failed" };
  if (!section) return { status: "refused", message: "You no longer have access to this section." };
  if (section.version !== version) return { status: "conflict", version: section.version };

  let content: Json;
  try {
    const doc = applySteps(parseDoc(section.content), steps);
    checkDoc(doc);
    content = doc.toJSON();
  } catch {
    return { status: "refused", message: "This edit doesn't fit the stored text." };
  }

  const { data, error } = await store(supabase, content);
  if (data) return data;
  const message = friendlyDbError(error, "");
  if (message) return { status: "refused", message };
  // Classes 22 and 23: the data itself was rejected, so sending it again can't help.
  return error && /^2[23]/.test(error.code) ? { status: "refused", message: "That edit is not valid." } : { status: "failed" };
}

/** Adds a student's edits to a section. */
export async function saveSteps(sectionId: string, version: number, clientId: string, steps: Json[]): Promise<SaveResult> {
  return applyAndStore(sectionId, version, steps, (supabase, content) =>
    supabase.rpc("save_section_steps", { p_section_id: sectionId, p_base_version: version, p_client_id: clientId, p_steps: steps, p_content: content }),
  );
}

/** Opens a comment thread and marks the words it is about. The browser chooses the id, so repeating this is safe. */
export async function openThread(
  thread: { id: string; sectionId: string; body: string },
  version: number,
  clientId: string,
  steps: Json[],
): Promise<SaveResult> {
  return applyAndStore(thread.sectionId, version, steps, (supabase, content) =>
    supabase.rpc("open_comment_thread", {
      p_thread_id: thread.id,
      p_section_id: thread.sectionId,
      p_base_version: version,
      p_client_id: clientId,
      p_steps: steps,
      p_content: content,
      p_body: thread.body,
    }),
  );
}

export async function replyToThread(threadId: string, body: string): Promise<ActionResult> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("reply_to_thread", { p_thread_id: threadId, p_body: body });
  return error ? { error: friendlyDbError(error, "We couldn't add your reply. Please try again.") } : {};
}

export async function setThreadResolved(threadId: string, resolved: boolean): Promise<ActionResult> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("set_thread_resolved", { p_thread_id: threadId, p_resolved: resolved });
  return error ? { error: friendlyDbError(error, `We couldn't ${resolved ? "resolve" : "reopen"} this thread. Please try again.`) } : {};
}

/** `version` is the one the person has on screen; the database refuses if there is a newer one. */
export async function setSectionStatus(sectionId: string, status: SectionStatus, version: number): Promise<ActionResult> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };

  if (status === "approved") {
    const error = await checkAgainstLog(supabase, sectionId, version);
    if (error) return { error };
  }

  const { error } = await supabase.rpc("set_section_status", { p_section_id: sectionId, p_status: status, p_version: version });
  return error ? { error: friendlyDbError(error, "We couldn't change the status. Please try again.") } : {};
}

/**
 * The database can't apply edits, so it stores whatever text it is sent along with them. Before an
 * approval, rebuild the text from every edit in the log and insist that it matches.
 */
async function checkAgainstLog(supabase: Client, sectionId: string, version: number) {
  const { data: section, error } = await supabase.from("sections").select("version, content").eq("id", sectionId).maybeSingle();
  if (error) return "We couldn't check the text. Please try again.";
  if (!section) return "Section not found.";
  if (section.version !== version) return "This section has changed since you opened it.";
  try {
    const doc = await replay(stepFetcher(supabase, sectionId), version);
    if (sameJson(doc.toJSON(), section.content)) return null;
  } catch (e) {
    if (!(e instanceof PaperError)) return "We couldn't check the text. Please try again.";
  }
  return "This text doesn't match its recorded edits, so it can't be approved.";
}

export async function addSection(projectId: string, _prev: ActionResult & { added?: string }, form: FormData): Promise<ActionResult & { added?: string }> {
  const title = String(form.get("title") ?? "").trim();
  if (!title) return { error: "Enter a section title." };
  if (title.length > MAX_TITLE) return { error: `A section title can have at most ${MAX_TITLE} characters.` };

  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("add_section", { p_project_id: projectId, p_title: title });
  return error ? { error: friendlyDbError(error, "We couldn't add the section. Please try again.") } : { added: title };
}

/** `position` counts from 1. */
export async function moveSection(sectionId: string, position: number): Promise<ActionResult> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("move_section", { p_section_id: sectionId, p_position: position });
  return error ? { error: friendlyDbError(error, "We couldn't move the section. Please try again.") } : {};
}
