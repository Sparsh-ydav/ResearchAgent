import "server-only";
import type { SuggestionKind } from "@/lib/database.types";
import { checkRewrite } from "./check";
import { AiError } from "./error";
import { askGemini } from "./gemini";
import { buildPrompt } from "./prompt";

export { AiError };

const TIMEOUT_MS = 40_000;

/** AI_BASE_URL is for tests. Anything but a local address must use https, or the key would travel in the open. */
function config() {
  const provider = process.env.AI_PROVIDER?.trim() || "gemini";
  const model = process.env.AI_MODEL?.trim().replace(/^models\//, "");
  const apiKey = process.env.AI_API_KEY?.trim();
  const baseUrl = process.env.AI_BASE_URL?.trim() || undefined;
  if (provider !== "gemini" || !model || !apiKey) return null;
  if (baseUrl && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|\/|$))/.test(baseUrl)) return null;
  return { model, apiKey, baseUrl };
}

/** False until the site's owner has set AI_MODEL, AI_API_KEY and the key that stores the answers. */
export function aiConfigured(): boolean {
  return config() !== null && !!process.env.SUPABASE_SECRET_KEY;
}

/**
 * Asks the model to rewrite a passage. The answer is only a suggestion: a professor decides.
 * Throws an AiError, whose message can be shown, if there is no answer that can be trusted.
 */
export async function suggestRewrite(kind: SuggestionKind, text: string): Promise<{ suggested: string; model: string; promptVersion: string }> {
  const settings = config();
  if (!settings) throw new AiError("AI suggestions aren't set up on this site yet.");

  const { version, ...prompt } = buildPrompt(kind, text.trim());
  const { rewrite, model } = await askGemini(prompt, { ...settings, timeoutMs: TIMEOUT_MS });
  return { suggested: checkRewrite(kind, text, rewrite), model, promptVersion: version };
}
