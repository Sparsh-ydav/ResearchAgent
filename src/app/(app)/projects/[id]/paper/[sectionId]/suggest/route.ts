import type { SuggestionKind } from "@/lib/database.types";
import { AiError, aiConfigured, suggestRewrite } from "@/lib/ai/suggest";
import { friendlyDbError } from "@/lib/errors";
import { SUGGESTION_KINDS } from "@/lib/suggestions";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUser } from "@/lib/supabase/server";
import { isObject } from "@/lib/sync/json";
import { anchoredPassages } from "@/lib/sync/marks";
import { parseDoc } from "@/lib/sync/schema";

export const maxDuration = 60;

const FAILED = "We couldn't get a suggestion. Please try again.";
const answer = (error?: string) => Response.json(error ? { error } : {}, { headers: { "Cache-Control": "no-store" } });

/**
 * Asks the model to rewrite the passage a suggestion mark is on, and stores the answer.
 *
 * Not a server action: the browser runs those one at a time, so autosave would wait for the model.
 * Server actions check where a request comes from, so this does too.
 */
export async function POST(request: Request, { params }: { params: Promise<{ sectionId: string }> }) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || new URL(origin).host !== host) return new Response(null, { status: 403 });

  const { sectionId } = await params;
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body) || typeof body.id !== "string" || typeof body.kind !== "string" || !(body.kind in SUGGESTION_KINDS)) return answer(FAILED);
  const { id } = body;
  const kind = body.kind as SuggestionKind;

  const { supabase, user } = await getUser();
  if (!user) return answer("Your session has expired. Sign in again.");
  if (!aiConfigured()) return answer("AI suggestions aren't set up on this site yet.");

  const { data: section } = await supabase.from("sections").select("content").eq("id", sectionId).maybeSingle();
  if (!section) return answer("Section not found.");
  let original: string;
  try {
    const parts = anchoredPassages(parseDoc(section.content), "suggestion").get(id);
    if (parts?.length !== 1) return answer("That text has changed, select it again.");
    original = parts[0].text;
  } catch {
    return answer(FAILED);
  }

  // Checks the role, the sign-in and the hourly limit, before any money is spent.
  const { error } = await supabase.rpc("request_ai_suggestion", { p_request_id: id, p_section_id: sectionId, p_kind: kind, p_original: original });
  if (error) return answer(friendlyDbError(error, FAILED));

  try {
    const { suggested, model, promptVersion } = await suggestRewrite(kind, original);
    const stored = await createAdminClient().rpc("record_ai_suggestion", {
      p_request_id: id,
      p_suggested: suggested,
      p_model: model,
      p_prompt_version: promptVersion,
    });
    if (stored.error) throw new Error(stored.error.message);
    return answer();
  } catch (e) {
    if (e instanceof AiError) return answer(e.message);
    console.error("Couldn't store a suggestion:", e);
    return answer(FAILED);
  }
}
