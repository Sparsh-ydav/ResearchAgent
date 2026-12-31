"use server";

import type { Json, SectionStatus, SuggestionDecision } from "@/lib/database.types";
import { friendlyDbError } from "@/lib/errors";
import { MAX_TITLE } from "@/lib/sections";
import { MAX_NOTE, approvalStep } from "@/lib/suggestions";
import { getUser } from "@/lib/supabase/server";
import { sameJson } from "@/lib/sync/json";
import { PaperError, applySteps, checkDoc, parseDoc } from "@/lib/sync/schema";
import type { SaveResult } from "@/lib/sync/session";
import { replay, stepFetcher } from "@/lib/sync/steps";
import { restoreStep } from "@/lib/versions";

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

const CHANGED = "The original text has changed since, so this suggestion can't be applied.";

/**
 * Approves or rejects an AI suggestion. For an approval, the edit is made here from the stored text
 * and suggestion, so nothing the browser sends can end up in the paper.
 */
export async function decideSuggestion(suggestionId: string, decision: SuggestionDecision, note: string): Promise<ActionResult> {
  if (note.length > MAX_NOTE) return { error: `A note can have at most ${MAX_NOTE.toLocaleString("en-GB")} characters.` };
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const failed = { error: `We couldn't ${decision === "approved" ? "approve" : "reject"} this suggestion. Please try again.` };

  // Someone may save an edit between reading the text and storing the new one; then start over.
  for (let attempt = 0; attempt < 5; attempt++) {
    const args = { p_suggestion_id: suggestionId, p_decision: decision, p_note: note };
    let edit = {};
    if (decision === "approved") {
      const { data: suggestion } = await supabase.from("ai_suggestions").select("id, section_id, original, suggested").eq("id", suggestionId).maybeSingle();
      if (!suggestion) return failed;
      const { data: section } = await supabase.from("sections").select("version, content").eq("id", suggestion.section_id).maybeSingle();
      if (!section) return failed;
      try {
        const doc = parseDoc(section.content);
        const step = approvalStep(doc, suggestion);
        if (!step) return { error: CHANGED };
        const steps = [step.toJSON() as Json];
        edit = {
          p_base_version: section.version,
          p_client_id: `approval-${suggestionId}`,
          p_steps: steps,
          p_content: applySteps(doc, steps).toJSON() as Json,
        };
      } catch {
        return failed;
      }
    }
    const { data, error } = await supabase.rpc("decide_ai_suggestion", { ...args, ...edit });
    if (error) return { error: friendlyDbError(error, failed.error) };
    if (data.status === "saved") return {};
    if (data.status === "text_changed") return { error: CHANGED };
  }
  return failed;
}

/** `version` is the one on the student's screen, with every edit saved. */
export async function saveVersion(sectionId: string, version: number): Promise<ActionResult> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("save_section_version", { p_section_id: sectionId, p_version: version });
  return error ? { error: friendlyDbError(error, "We couldn't save a version. Please try again.") } : {};
}

/** Brings back an older version, as one edit on top of all others. */
export async function restoreVersion(versionId: string): Promise<ActionResult> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const failed = { error: "We couldn't restore this version. Please try again." };

  const { data: old } = await supabase.from("section_versions").select("section_id, content").eq("id", versionId).maybeSingle();
  if (!old) return failed;
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: section } = await supabase.from("sections").select("version, content").eq("id", old.section_id).maybeSingle();
    if (!section) return failed;
    let step;
    try {
      const doc = parseDoc(old.content);
      if (!sameJson(doc.toJSON(), old.content)) throw new PaperError("The stored version isn't in the usual form");
      step = restoreStep(parseDoc(section.content), doc);
    } catch {
      return { error: "This text is damaged, so it can't be restored." };
    }
    const { data, error } = await supabase.rpc("restore_section_version", {
      p_version_id: versionId,
      p_base_version: section.version,
      p_client_id: `restore-${versionId}`,
      p_steps: [step.toJSON() as Json],
      p_content: old.content,
    });
    if (error) return { error: friendlyDbError(error, failed.error) };
    if (data.status === "saved") return {};
  }
  return failed;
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

export async function renameSection(sectionId: string, title: string): Promise<ActionResult> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("rename_section", { p_section_id: sectionId, p_title: title });
  return error ? { error: friendlyDbError(error, "We couldn't rename the section. Please try again.") } : {};
}

export async function removeSection(sectionId: string): Promise<ActionResult> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("remove_section", { p_section_id: sectionId });
  return error ? { error: friendlyDbError(error, "We couldn't remove the section. Please try again.") } : {};
}

/** `position` counts from 1. */
export async function moveSection(sectionId: string, position: number): Promise<ActionResult> {
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.rpc("move_section", { p_section_id: sectionId, p_position: position });
  return error ? { error: friendlyDbError(error, "We couldn't move the section. Please try again.") } : {};
}
