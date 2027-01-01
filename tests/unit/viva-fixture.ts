import { createHash } from "node:crypto";
import type { Json } from "@/lib/database.types";
import type { AiEntry, LogEntry, Thread, Version, VivaData } from "@/lib/viva/types";
import { hashedTime } from "@/lib/viva/text";

export const PROJECT = "11111111-1111-4111-8111-111111111111";
export const PROF = "22222222-2222-4222-8222-222222222222";
export const STUDENT = "33333333-3333-4333-8333-333333333333";
export const id = (n: number) => `44444444-4444-4444-8444-${String(n).padStart(12, "0")}`;
const at = (minute: number) => new Date(Date.UTC(2026, 10, 2, 9, minute)).toISOString().replace("Z", "+00:00");

/** Log entries hashed the way the database does it. */
export function chain(entries: { type: string; payload?: Json; actor?: string | null; minute?: number; entity?: string }[]): LogEntry[] {
  let prev = "0".repeat(64);
  return entries.map(({ type, payload = {}, actor = STUDENT, minute, entity = PROJECT }, i) => {
    const created_at = at(minute ?? i);
    const spaced = JSON.stringify(payload, null, 1).replace(/\n */g, (_, offset: number, all: string) => (/[{[]/.test(all[offset - 1]) || /^\n *[}\]]/.test(all.slice(offset)) ? "" : " "));
    const text = [prev, PROJECT, actor ?? "", type, "project", entity, spaced, hashedTime(created_at)].join("|");
    const entry = { id: i + 1, actor_id: actor, event_type: type, entity_type: "project", entity_id: entity, payload, created_at, prev_hash: prev, hash: createHash("sha256").update(text).digest("hex") };
    prev = entry.hash;
    return entry;
  });
}

export const paragraph = (...content: Json[]): Json => ({ type: "paragraph", content });
export const text = (value: string, ...marks: Json[]): Json => ({ type: "text", text: value, ...(marks.length && { marks }) });
export const doc = (...content: Json[]): Json => ({ type: "doc", content });

export function section(n: number, title: string, content: Json = doc({ type: "paragraph" }), extra: Partial<VivaData["sections"][number]> = {}): VivaData["sections"][number] {
  return { id: id(n), title, position: n, status: "not_started", content, version: 0, steps_hash: "0".repeat(64), word_count: 0, last_edited_at: null, last_edited_by: null, created_by: PROF, created_at: at(0), word_goal: null, ...extra };
}
export function source(n: number, title: string, extra: Partial<VivaData["sources"][number]> = {}): VivaData["sources"][number] {
  return { id: id(100 + n), kind: "url", title, authors: "", year: null, link: "https://example.org/", file_path: null, uploaded_by: STUDENT, created_at: at(n), status: "approved", review_note: "", reviewed_by: PROF, reviewed_at: at(n + 1), withdrawn_at: null, withdrawn_by: null, ...extra };
}
export function version(n: number, sectionId: string, extra: Partial<Version> = {}): Version {
  return { id: id(200 + n), section_id: sectionId, number: n, reason: "manual", restored_from: null, title: "", status: "drafting", step_version: n, steps_hash: "a".repeat(64), word_count: 10 * n, diff: [], author_id: STUDENT, created_at: at(n), ...extra };
}
export function ai(n: number, sectionId: string, extra: Partial<AiEntry> = {}): AiEntry {
  return { id: id(300 + n), section_id: sectionId, kind: "clarity", original: "Original words", requested_by: STUDENT, requested_at: at(n), suggested: "Suggested words", model: "test-model", prompt_version: "clarity-1", answered_at: at(n), decision: null, note: null, decided_by: null, decided_at: null, ...extra };
}
export function thread(n: number, sectionId: string, bodies: string[], extra: Partial<Thread> = {}): Thread {
  return { id: id(400 + n), section_id: sectionId, quoted_text: "Quoted words", created_by: PROF, created_at: at(n), resolved_at: null, resolved_by: null, comments: bodies.map((body, i) => ({ id: id(500 + 10 * n + i), author_id: i % 2 ? STUDENT : PROF, body, created_at: at(n + i) })), ...extra };
}

/** A project with nothing in it but the default of one section. */
export function emptyData(extra: Partial<VivaData> = {}): VivaData {
  const timeline = extra.timeline ?? chain([{ type: "project.created", actor: PROF, payload: { title: "Soil microbes" } }, { type: "viva.generated", actor: PROF }]);
  return {
    generated_at: "2026-11-02T12:00:00.123456+00:00",
    generated_by: PROF,
    project: { id: PROJECT, title: "Soil microbes", description: "", deadline: null, citation_style: "apa", created_by: PROF, created_at: at(0), updated_at: at(0), deleted_at: null, deleted_by: null, practice: false },
    people: [{ id: PROF, name: "Ada Okafor", email: "ada@example.org", role: "professor", joined_at: at(0) }],
    chain: { problems: [], entries: timeline.length, latest_hash: timeline.at(-1)!.hash },
    sources: [],
    sections: [section(1, "Introduction")],
    versions: [],
    ai: [],
    comments: [],
    ...extra,
    timeline,
  };
}
