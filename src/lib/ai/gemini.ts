import { AiError } from "./error";

const BASE_URL = "https://generativelanguage.googleapis.com";
/** For the answer and the model's thinking together. A full-length passage needs about 1,500. */
const MAX_OUTPUT_TOKENS = 16_384;

type Prompt = { system: string; user: string };
type Options = { apiKey: string; model: string; baseUrl?: string; timeoutMs: number };

type Reply = {
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  promptFeedback?: { blockReason?: string };
  modelVersion?: string;
  error?: { status?: string };
};

const BUSY = "The AI service is busy right now. Please try again in a minute.";
const REFUSED = "The AI declined to work on this passage. Try selecting a different one.";

/** Asks Gemini (REST, models.generateContent) and returns its `rewrite`. */
export async function askGemini(prompt: Prompt, { apiKey, model, baseUrl, timeoutMs }: Options): Promise<{ rewrite: string; model: string }> {
  const url = `${(baseUrl || BASE_URL).replace(/\/+$/, "")}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let status: number;
  let reply: Reply;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: "user", parts: [{ text: prompt.user }] }],
        generationConfig: {
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          responseMimeType: "application/json",
          responseSchema: { type: "OBJECT", properties: { rewrite: { type: "STRING" } }, required: ["rewrite"] },
        },
      }),
      cache: "no-store",
      redirect: "error", // never carry the key to another address
      signal: AbortSignal.timeout(timeoutMs),
    });
    status = response.status;
    reply = ((await response.json().catch((error) => {
      if (error instanceof SyntaxError) return null; // an error page, say
      throw error;
    })) ?? {}) as Reply;
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new AiError("The AI took too long to answer. Please try again.");
    console.error("Couldn't reach the AI service:", error instanceof Error ? error.name : "unknown error");
    throw new AiError("We couldn't reach the AI service. Please try again in a minute.");
  }

  if (status !== 200) {
    // Only codes are logged: the full reply could repeat the student's text.
    console.error(`The AI service answered ${status} ${/^[A-Z_]{1,40}$/.exec(reply.error?.status ?? "")?.[0] ?? ""}`);
    if (status === 429 || status >= 500) throw new AiError(BUSY);
    throw new AiError("AI suggestions aren't set up correctly. Please tell whoever runs this site.");
  }

  const candidate = reply.candidates?.[0];
  const reason = candidate?.finishReason;
  if (reply.promptFeedback?.blockReason) throw new AiError(REFUSED);
  if (reason === "MAX_TOKENS") throw new AiError("The AI's answer was cut short. Select a shorter passage and try again.");
  if (reason && reason !== "STOP") throw new AiError(REFUSED); // SAFETY, RECITATION and the like

  try {
    const text = candidate!.content!.parts!.filter((part) => !part.thought).map((part) => part.text ?? "").join("");
    const { rewrite } = JSON.parse(text) as { rewrite?: unknown };
    if (typeof rewrite === "string") return { rewrite, model: String(reply.modelVersion || model).slice(0, 200) };
  } catch {
    // handled below
  }
  throw new AiError("The AI's answer couldn't be read. Please try again.");
}
