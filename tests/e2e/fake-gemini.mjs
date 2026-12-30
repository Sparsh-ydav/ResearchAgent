// Stands in for Google's Gemini API in tests, so that no test ever calls the real one.
//
// The answer depends only on the request:
//   clarity   "In short, " and the passage
//   grammar   the passage with "teh" and "a experiment" corrected, or else a full stop added
//   tighten   the passage without filler such as "very" and "in order", or else without its first adverb
// So one passage gets three different suggestions. A passage containing one of the words below gets
// that failure instead.
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

export const FAKE_KEY = "fake-key-for-tests";
export const FAKE_MODEL = "fake-gemini";

const FAILURES = {
  fakebusy: () => [429, { error: { code: 429, status: "RESOURCE_EXHAUSTED" } }],
  fakeblocked: () => [200, { promptFeedback: { blockReason: "SAFETY" } }],
  faketruncated: () => [200, { candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"rewrite": "The' }] } }] }],
  fakecitation: (passage) => [200, answer(`${passage} (Smith, 2020)`)],
  fakeslow: () => null, // never answers
};

const REWRITES = {
  clarity: (text) => `In short, ${text}`,
  grammar: (text) => {
    const fixed = text.replace(/\bteh\b/g, "the").replace(/\ba experiment/g, "an experiment");
    return fixed === text ? `${text}.` : fixed;
  },
  tighten: (text) => {
    const cut = text.replace(/\b(?:very|really|quite|actually) /g, "").replace(/\bin order to\b/g, "to");
    return cut === text ? text.replace(/\b\w+ly /, "") : cut;
  },
};

function answer(rewrite) {
  return { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text: JSON.stringify({ rewrite }) }] } }], modelVersion: FAKE_MODEL };
}

/** @returns {[number, unknown] | null} */
function reply(request, body) {
  if (request.url === "/") return [200, "ready"];
  if (request.method !== "POST" || request.url !== `/v1beta/models/${FAKE_MODEL}:generateContent`) return [404, { error: { code: 404, status: "NOT_FOUND" } }];
  if (request.headers["x-goog-api-key"] !== FAKE_KEY) return [403, { error: { code: 403, status: "PERMISSION_DENIED" } }];

  const { systemInstruction, contents } = JSON.parse(body);
  const { passage } = JSON.parse(contents[0].parts[0].text);
  const failure = Object.keys(FAILURES).find((word) => passage.includes(word));
  if (failure) return FAILURES[failure](passage);

  const task = systemInstruction.parts[0].text.split("Task: ").at(-1);
  const kind = task.includes("fewer words") ? "tighten" : task.includes("grammar") ? "grammar" : "clarity";
  return [200, answer(REWRITES[kind](passage))];
}

export function createFakeGemini() {
  return createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    let result;
    try {
      result = reply(request, body);
    } catch {
      result = [400, { error: { code: 400, status: "INVALID_ARGUMENT" } }];
    }
    if (result) response.writeHead(result[0], { "Content-Type": "application/json" }).end(JSON.stringify(result[1]));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  createFakeGemini().listen(Number(process.env.FAKE_GEMINI_PORT), "127.0.0.1");
}
