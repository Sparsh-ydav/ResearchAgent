import type { CitationStyleEnum, SectionStatus, SourceStatus, SuggestionKind, VersionReason } from "@/lib/database.types";
import { formatDate } from "@/lib/format";
import { STATUS_LABELS, memberName, wordLabel } from "@/lib/sections";
import { SOURCE_STATUS_LABELS } from "@/lib/sources";
import { isObject } from "@/lib/sync/json";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import type { LogEntry, Version, VivaData } from "./types";

export const KIND_LABELS: Record<SuggestionKind, string> = {
  clarity: "Improve clarity",
  grammar: "Fix grammar",
  tighten: "Tighten",
};

/** Names and titles by id, for everything the package mentions. */
export function lookups(data: VivaData) {
  const people = new Map(data.people.map((p) => [p.id, memberName({ display_name: p.name, email: p.email })]));
  const sections = new Map(data.sections.map((s) => [s.id, s.title]));
  const versions = new Map(data.versions.map((v) => [v.id, v.number]));
  return {
    person: (id: string | null) => people.get(id ?? "") ?? "a former member",
    section: (id: unknown) => sections.get(String(id)) ?? "a section",
    version: (id: string | null) => versions.get(id ?? ""),
  };
}
export type Lookups = ReturnType<typeof lookups>;

/** The start of a long text, cut between characters. */
export function clip(text: string, max: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  return `${line.slice(0, max).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}…`;
}

const quote = (value: unknown, max = 200) => `“${clip(String(value ?? ""), max)}”`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function versionReason(v: Pick<Version, "reason" | "status">, restoredNumber?: number): string {
  const labels: Record<VersionReason, string> = {
    manual: "Saved by hand",
    status: `Status changed to ${STATUS_LABELS[v.status]?.toLowerCase() ?? v.status}`,
    suggestion: "AI suggestion approved",
    autosave: "Saved automatically",
    restore: restoredNumber ? `Version ${restoredNumber} restored` : "An older version restored",
  };
  return labels[v.reason] ?? v.reason;
}

/** One entry of the activity log as a sentence. Payloads are read as untrusted: a missing value never fails. */
export function sentence(entry: LogEntry, names: Lookups): string {
  const p = isObject(entry.payload) ? entry.payload : {};
  const who = names.person(entry.actor_id);
  const words = typeof p.word_count === "number" ? ` (${wordLabel(p.word_count)})` : "";
  const status = (value: unknown) => STATUS_LABELS[value as SectionStatus]?.toLowerCase() ?? String(value);
  const note = p.note ? ` Note: ${quote(p.note, 400)}` : "";

  switch (entry.event_type) {
    case "project.created":
      return `${who} created the project ${quote(p.title)}.`;
    case "project.updated": {
      const show = (field: string, value: unknown) =>
        value === null || value === undefined ? "none"
        : field === "citation_style" ? (CITATION_STYLE_LABELS[value as CitationStyleEnum] ?? String(value))
        : field === "deadline" ? formatDate(String(value))
        : quote(value);
      const changes = Object.entries(p).map(([field, change]) => {
        const name = field.replace(/_/g, " ");
        return isObject(change) && "to" in change ? `the ${name} from ${show(field, change.from)} to ${show(field, change.to)}` : `the ${name}`;
      });
      return `${who} changed ${changes.join(", and ") || "the project settings"}.`;
    }
    case "invite.created":
      return `${who} invited ${String(p.email ?? "someone")}.`;
    case "invite.cancelled":
      return `${who} cancelled the invite to ${String(p.email ?? "someone")}.`;
    case "member.left":
      return `${quote(p.name)} left the project.`;
    case "member.removed":
      return `${who} removed ${quote(p.name)} from the project.`;
    case "project.deleted":
      return `${who} deleted the project.`;
    case "project.restored":
      return `${who} restored the project.`;
    case "section.goal_set":
      return p.to ? `${who} set a goal of ${wordLabel(Number(p.to))} for ${quote(p.title)}.` : `${who} removed the word goal of ${quote(p.title)}.`;
    case "member.renamed":
      return `${quote(p.from)} changed their name to ${quote(p.to)}.`;
    case "member.joined":
      return `${who} joined as ${p.role === "professor" ? "professor" : "student"}.`;
    case "section.defaults_added":
      return `The standard sections were added: ${Array.isArray(p.titles) ? p.titles.map(String).join(", ") : "none"}.`;
    case "section.added":
      return `${who} added the section ${quote(p.title)}.`;
    case "section.renamed":
      return `${who} renamed the section ${quote(p.from)} to ${quote(p.to)}.`;
    case "section.removed":
      return `${who} removed the empty section ${quote(p.title)}.`;
    case "section.moved":
      return `${who} moved ${quote(p.title)} from place ${String(p.from)} to ${String(p.to)}.`;
    case "section.edited":
      return `${who} edited ${quote(p.title)}${words}.`;
    case "section.status_changed":
      return p.reason === "edited"
        ? `${quote(p.title)} went from ${status(p.from)} to ${status(p.to)} because ${who} edited it${words}.`
        : `${who} changed ${quote(p.title)} from ${status(p.from)} to ${status(p.to)}${words}.`;
    case "source.added":
      return `${who} added the source ${quote(p.title)}.`;
    case "source.edited":
      return `${who} corrected the source ${quote(isObject(p.from) ? p.from.title : "")}${isObject(p.to) && isObject(p.from) && p.to.title !== p.from.title ? `, now ${quote(p.to.title)}` : ""}.`;
    case "source.withdrawn":
      return `${who} withdrew the source ${quote(p.title)}.`;
    case "source.put_back":
      return `${who} put back the source ${quote(p.title)}.`;
    case "source.reviewed":
      return `${who} marked the source ${quote(p.title)} as ${SOURCE_STATUS_LABELS[p.to as SourceStatus]?.toLowerCase() ?? String(p.to)}.${note}`;
    case "comment.thread_opened":
      return `${who} commented on ${quote(p.quoted_text, 120)} in ${quote(p.section)}: ${quote(p.body, 400)}`;
    case "comment.replied":
      return `${who} replied to a comment in ${quote(names.section(p.section_id))}: ${quote(p.body, 400)}`;
    case "comment.resolved":
    case "comment.reopened":
      return `${who} ${entry.event_type.slice(8)} the comment on ${quote(p.quoted_text, 120)} in ${quote(names.section(p.section_id))}.`;
    case "suggestion.requested":
      return `${who} asked the AI to ${KIND_LABELS[p.kind as SuggestionKind]?.toLowerCase() ?? "rewrite"} in ${quote(p.section)}: ${quote(p.original, 120)}`;
    case "suggestion.created":
      return `The AI (${String(p.model ?? "unknown model")}) answered ${names.person(String(p.requested_by))} with ${quote(p.suggested, 120)}.`;
    case "suggestion.approved":
    case "suggestion.rejected":
      return `${who} ${entry.event_type.slice(11)} the AI suggestion ${quote(p.suggested, 120)} in ${quote(p.section)}.${note}`;
    case "version.saved":
      return `Version ${String(p.number)} of ${quote(p.section)} was saved${words}. Reason: ${
        { manual: "saved by hand", status: "status change", suggestion: "AI suggestion approved", autosave: "automatic", restore: "older version restored" }[
          String(p.reason)
        ] ?? String(p.reason)
      }.`;
    case "viva.generated":
      return `${who} generated a viva package.`;
    default:
      return `${capital(who)}: ${entry.event_type.replace(/[._]/g, " ")}.`;
  }
}

export type Change = { op: "removed" | "added"; before: string; changed: string; after: string };

const CONTEXT = 60;
const CHANGED = 600;

/** `text` around what differs from `other`: the words that changed, with a little of what is on each side. */
function excerpt(op: Change["op"], text: string, other: string | undefined): Change {
  let start = 0;
  let end = text.length;
  if (other !== undefined) {
    const shorter = Math.min(text.length, other.length);
    while (start < shorter && text[start] === other[start]) start++;
    let tail = 0;
    while (tail < shorter - start && text[end - 1 - tail] === other[other.length - 1 - tail]) tail++;
    end -= tail;
    // Out to whole words, which also keeps surrogate pairs together.
    while (start > 0 && !/\s/.test(text[start - 1])) start--;
    while (end < text.length && !/\s/.test(text[end])) end++;
  }
  const left = Math.max(0, start - CONTEXT);
  const from = left && Math.max(left, text.indexOf(" ", left) + 1 || left);
  const right = Math.min(text.length, end + CONTEXT);
  const lastSpace = text.lastIndexOf(" ", right);
  const to = right === text.length ? right : lastSpace > end ? lastSpace : right;
  return {
    op,
    before: from < start ? (from > 0 ? "… " : "") + text.slice(from, start) : from > 0 ? "… " : "",
    changed: end - start > CHANGED ? clip(text.slice(start, end), CHANGED) : text.slice(start, end),
    after: text.slice(end, to) + (to < text.length ? " …" : ""),
  };
}

/** A stored diff for reading. A paragraph removed and one added in its place are compared with each other. */
export function changes(diff: Version["diff"]): Change[] {
  const out: Change[] = [];
  const lines = Array.isArray(diff) ? diff : [];
  for (let i = 0; i < lines.length; ) {
    const removed: string[] = [];
    const added: string[] = [];
    while (lines[i]?.op === "removed") removed.push(String(lines[i++].text));
    while (lines[i]?.op === "added") added.push(String(lines[i++].text));
    if (!removed.length && !added.length) i++;
    for (let n = 0; n < Math.max(removed.length, added.length); n++) {
      if (removed[n] !== undefined) out.push(excerpt("removed", removed[n], added[n]));
      if (added[n] !== undefined) out.push(excerpt("added", added[n], removed[n]));
    }
  }
  return out.filter((c) => (c.before + c.changed + c.after).trim());
}

/** When something was logged, as it was hashed: UTC with six decimals. JSON drops the zeros at the end. */
export function hashedTime(timestamp: string): string {
  const [, whole, fraction = "", zone] = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d:\d\d)$/.exec(timestamp) ?? [];
  if (!whole) return timestamp;
  return `${new Date(whole + zone).toISOString().slice(0, 19)}.${fraction.padEnd(6, "0")}Z`;
}

