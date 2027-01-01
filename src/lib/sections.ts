import type { SectionStatus } from "@/lib/database.types";
import { isObject } from "@/lib/sync/json";

export const STATUS_LABELS: Record<SectionStatus, string> = {
  not_started: "Not started",
  drafting: "Drafting",
  ready_for_review: "Ready for review",
  approved: "Approved",
};

export const MAX_TITLE = 120;

export type Member = { user_id: string; name: string };
export type Viewer = { user_id: string; section_id: string };

export function memberName(user: { display_name: string; email: string | null } | null): string {
  return user?.display_name || user?.email || "Guest";
}

/** The name of someone who did something, even if they have left the project. */
export function memberLabel(members: Member[], userId: string): string {
  return members.find((m) => m.user_id === userId)?.name ?? "A former member";
}

/** Moves the item with this id by `delta` places. Returns null if it is already at that end. */
export function moveItem<T extends { id: string }>(items: T[], id: string, delta: -1 | 1): { items: T[]; position: number } | null {
  const from = items.findIndex((item) => item.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= items.length) return null;
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return { items: next, position: to + 1 };
}

export function wordLabel(words: number): string {
  return `${words.toLocaleString("en-GB")} ${words === 1 ? "word" : "words"}`;
}

/** "101 of 400 words" with a goal, "101 words" without. */
export function goalLabel(words: number, goal: number | null): string {
  return goal ? `${words.toLocaleString("en-GB")} of ${wordLabel(goal)}` : wordLabel(words);
}

/** "4 of 8 approved, 1 ready for review, 2,310 words" */
export function progressSummary(sections: { status: SectionStatus; word_count: number }[]): string {
  const count = (status: SectionStatus) => sections.filter((s) => s.status === status).length;
  const ready = count("ready_for_review");
  return [
    `${count("approved")} of ${sections.length} approved`,
    ...(ready ? [`${ready} ready for review`] : []),
    wordLabel(sections.reduce((sum, s) => sum + s.word_count, 0)),
  ].join(", ");
}

/** Reads presence sent by other browsers. Anything malformed is ignored. */
export function parseViewers(presence: Record<string, unknown>): Viewer[] {
  const seen = new Map<string, Viewer>();
  for (const entry of Object.values(presence).flat()) {
    if (!isObject(entry)) continue;
    const { user_id, section_id } = entry;
    if (typeof user_id !== "string" || typeof section_id !== "string") continue;
    seen.set(`${user_id} ${section_id}`, { user_id, section_id });
  }
  return [...seen.values()];
}

/**
 * Names of the people viewing a section, the reader first as "You". Names come from the project's
 * members, never from what a browser announces about itself.
 */
export function viewerNames(viewers: Viewer[], sectionId: string, members: Member[], myId: string): string[] {
  const names: string[] = [];
  for (const v of viewers) {
    if (v.section_id !== sectionId) continue;
    if (v.user_id === myId) names.unshift("You");
    else names.push(members.find((m) => m.user_id === v.user_id)?.name ?? "A new member");
  }
  return names;
}

/** Accepts what people paste as an address, e.g. "example.org". Returns null if it isn't a safe link. */
export function normalizeLink(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  const address = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d/.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(address);
    if (url.protocol === "mailto:") return url.pathname.includes("@") ? address : null;
    return ["http:", "https:"].includes(url.protocol) && url.hostname ? address : null;
  } catch {
    return null;
  }
}

export type Waiting = { project_id: string; section_id: string | null; kind: "suggestion" | "section" | "source"; waiting: number };

/** Suggestions a professor hasn't decided on, per section. */
export function suggestionsWaiting(rows: Waiting[]): Record<string, number> {
  return Object.fromEntries(rows.flatMap((r) => (r.kind === "suggestion" && r.section_id ? [[r.section_id, r.waiting]] : [])));
}

/** "2 suggestions waiting" */
export function waitingLabel(n: number, what: string): string {
  return `${n} ${what}${n === 1 ? "" : "s"} waiting`;
}

/** Everything a professor has to decide in one project: "1 section to approve, 2 suggestions waiting". Empty if nothing. */
export function waitingSummary(rows: Waiting[], projectId: string): string {
  const total = (kind: Waiting["kind"]) => rows.reduce((sum, r) => sum + (r.project_id === projectId && r.kind === kind ? r.waiting : 0), 0);
  const ready = total("section");
  return [
    ready && `${ready} ${ready === 1 ? "section" : "sections"} to approve`,
    total("suggestion") && waitingLabel(total("suggestion"), "suggestion"),
    total("source") && waitingLabel(total("source"), "source"),
  ]
    .filter(Boolean)
    .join(", ");
}
