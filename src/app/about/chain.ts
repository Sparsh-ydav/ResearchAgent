import { createHash } from "node:crypto";

/** One entry of the example log, with invented ids and times. */
export type Entry = { who: string; type: string; about: [type: string, id: string]; payload: string; at: string };

const PROJECT = "11111111-1111-4111-8111-111111111111";
const PROFESSOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STUDENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SUGGESTION = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const SECTION = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

export const EXAMPLE: (Entry & { says: string })[] = [
  { says: "The professor opens the project.", who: PROFESSOR, type: "project.created", about: ["project", PROJECT], payload: '{"title": "Example project"}', at: "2027-01-11T09:00:00.000000Z" },
  { says: "The student joins.", who: STUDENT, type: "member.joined", about: ["user", STUDENT], payload: '{"role": "student"}', at: "2027-01-11T09:20:00.000000Z" },
  { says: "The student edits the Results.", who: STUDENT, type: "section.edited", about: ["section", SECTION], payload: '{"title": "Results"}', at: "2027-01-12T14:05:00.000000Z" },
  { says: "The professor approves an AI suggestion.", who: PROFESSOR, type: "suggestion.approved", about: ["suggestion", SUGGESTION], payload: '{"section": "Results"}', at: "2027-01-13T10:30:00.000000Z" },
  { says: "The professor approves the Results.", who: PROFESSOR, type: "section.status_changed", about: ["section", SECTION], payload: '{"to": "approved"}', at: "2027-01-14T16:45:00.000000Z" },
];

/** Which entry the example changes afterwards, and what it says then. */
export const CHANGED = 3;
export const REWRITTEN = EXAMPLE.map((entry, i) => (i === CHANGED ? { ...entry, says: "The professor rejects an AI suggestion.", type: "suggestion.rejected" } : entry));

/**
 * The fingerprints of a log, worked out the way activity_log_canonical() in the database does it
 * and check-chain.py in every viva package checks it.
 */
export function chain(entries: Entry[]): { text: string; hash: string }[] {
  let previous = "0".repeat(64);
  return entries.map(({ who, type, about, payload, at }) => {
    const text = [previous, PROJECT, who, type, ...about, payload, at].join("|");
    previous = createHash("sha256").update(text).digest("hex");
    return { text, hash: previous };
  });
}
