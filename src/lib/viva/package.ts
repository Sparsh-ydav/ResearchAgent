import { strToU8, zipSync, type Zippable } from "fflate";
import { formatDateTime } from "@/lib/format";
import { STATUS_LABELS } from "@/lib/sections";
import { paperPdf, vivaPdf } from "./document";
import { CHAIN_JSON, PACKAGE_PDF, chainHeadline, textHeadline } from "./names";
import { limitDepth } from "./paper";
import { KIND_LABELS, hashedTime, lookups, sentence, versionReason } from "./text";
import type { ChainResult, VivaData } from "./types";

/**
 * A CSV file that spreadsheets open safely. Text that could start a formula gets an apostrophe in
 * front, and all text is quoted, so that a list separator inside it can't start a new cell either.
 */
export function csv(rows: Record<string, unknown>[], columns: string[]): string {
  const cell = (value: unknown) => {
    if (typeof value === "number") return String(value);
    const text = String(value ?? "");
    return `"${(/^\s*[=+\-@\t\r\n＝＋－＠]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  };
  const lines = [columns.map(cell), ...rows.map((row) => columns.map((name) => cell(row[name])))];
  // Excel only reads UTF-8 correctly with this mark at the start.
  return `\ufeff${lines.map((line) => line.join(",")).join("\r\n")}\r\n`;
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export function chainResult(data: VivaData): ChainResult {
  return {
    project_id: data.project.id,
    generated_at: data.generated_at,
    entries: data.chain.entries,
    latest_hash: data.chain.latest_hash,
    problems: data.chain.problems,
    text_problems: data.text_problems ?? [],
  };
}

const CHECKER = `# Checks the hash chain in data/timeline.json. Needs Python 3 and nothing else.
# Usage: python3 check-chain.py [path to timeline.json]
import hashlib
import json
import pathlib
import sys

path = sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).parent / "data" / "timeline.json"
with open(path, encoding="utf-8") as file:
    log = json.load(file)

previous = "0" * 64
problems = 0
for entry in log["entries"]:
    text = "|".join([
        entry["prev_hash"],
        log["project_id"],
        entry["actor_id"] or "",
        entry["event_type"],
        entry["entity_type"],
        entry["entity_id"],
        json.dumps(entry["payload"], ensure_ascii=False),
        entry["created_at"],
    ])
    if entry["prev_hash"] != previous:
        problems += 1
        print("Entry", entry["id"], "does not follow the entry before it")
    if hashlib.sha256(text.encode("utf-8")).hexdigest() != entry["hash"]:
        problems += 1
        print("Entry", entry["id"], "does not match its hash")
    previous = entry["hash"]

print(len(log["entries"]), "entries checked,", problems, "problems")
print("Latest hash:", previous)
sys.exit(1 if problems else 0)
`;

function readme(data: VivaData): string {
  return `VIVA PACKAGE

Generated:       ${formatDateTime(data.generated_at)}
Project id:      ${data.project.id}
Activity log:    ${data.chain.entries} entries. ${chainHeadline(data.chain)}
Text:            ${textHeadline(data.text_problems ?? [])}
Latest hash:     ${data.chain.latest_hash}


FILES

${PACKAGE_PDF}    Everything, set for reading and printing
paper.pdf           The paper by itself
check-chain.py      Checks the activity log (see below)
data/               The same records as data, in JSON and CSV:
  timeline          The activity log, with full hashes
  sources           Every source, with its link, status and review note
  versions          Every saved version of each section, and what changed
  ai-log            Every AI request, answer and decision
  comments          Every comment and reply
  chain.json        The result of the check at the time of generation
  everything.json   All of it as stored, including the text of the paper

In the CSV files, text that a spreadsheet could take for a formula has an
apostrophe (') in front. The JSON files have the exact text.


CHECKING THE HASH CHAIN YOURSELF

Run this in the unzipped folder:

  python3 check-chain.py

It recalculates every hash and prints the latest one. It must be the same as the
latest hash above and on the cover of the PDF.

To check it in another way, take each entry of data/timeline.json in order and
join these with | between them:

  prev_hash, project_id, actor_id (empty if null), event_type, entity_type,
  entity_id, payload, created_at

The payload is JSON with a space after each colon and comma, and its keys in the
order given. The SHA-256 of that text, in UTF-8, is the entry's hash. The entry's
prev_hash is the hash of the entry before it, or 64 zeros for the first.

What this proves: the entries agree with each other and with the latest hash.
To show that nothing was rewritten since an earlier date, look up the latest
hash of a package generated then. It must still be in this timeline.
`;
}

/** Everything in the ZIP except the PDFs. */
export function dataFiles(data: VivaData): Record<string, string> {
  const names = lookups(data);
  const text = (lines: { op: string; text: string }[], op: string) => (Array.isArray(lines) ? lines : []).filter((l) => l.op === op).map((l) => l.text).join("\n");
  const timeline = data.timeline.map((entry) => ({ ...entry, created_at: hashedTime(entry.created_at) }));
  const versions = data.versions.map((v) => ({ ...v, section: names.section(v.section_id) }));

  return {
    "README.txt": readme(data),
    "check-chain.py": CHECKER,
    [CHAIN_JSON]: json(chainResult(data)),
    "data/everything.json": json(data),
    "data/timeline.json": json({ project_id: data.project.id, latest_hash: data.chain.latest_hash, entries: timeline }),
    "data/timeline.csv": csv(
      timeline.map((e) => ({ ...e, who: e.actor_id ? names.person(e.actor_id) : "", what: sentence(e, names), payload: JSON.stringify(e.payload) })),
      ["id", "created_at", "who", "what", "event_type", "entity_type", "entity_id", "actor_id", "payload", "prev_hash", "hash"],
    ),
    "data/sources.json": json(data.sources),
    "data/sources.csv": csv(
      data.sources.map((s) => ({ ...s, added_by: names.person(s.uploaded_by), added_at: s.created_at, reviewed_by: s.reviewed_by && names.person(s.reviewed_by) })),
      ["id", "kind", "title", "authors", "year", "link", "added_by", "added_at", "status", "review_note", "reviewed_by", "reviewed_at", "withdrawn_at"],
    ),
    "data/versions.json": json(versions),
    "data/versions.csv": csv(
      versions.map((v) => ({
        ...v,
        why: versionReason(v, names.version(v.restored_from)),
        status: STATUS_LABELS[v.status] ?? v.status,
        words: v.word_count,
        saved_by: names.person(v.author_id),
        saved_at: v.created_at,
        removed: text(v.diff, "removed"),
        added: text(v.diff, "added"),
      })),
      ["id", "section", "number", "why", "status", "words", "saved_by", "saved_at", "removed", "added", "steps_hash"],
    ),
    "data/ai-log.json": json(data.ai),
    "data/ai-log.csv": csv(
      data.ai.map((a) => ({
        ...a,
        section: names.section(a.section_id),
        kind: KIND_LABELS[a.kind] ?? a.kind,
        requested_by: names.person(a.requested_by),
        decision: a.decision ?? (a.suggested === null ? "no answer" : "waiting"),
        decided_by: a.decided_by && names.person(a.decided_by),
      })),
      ["id", "section", "kind", "requested_by", "requested_at", "original", "suggested", "model", "prompt_version", "answered_at", "decision", "note", "decided_by", "decided_at"],
    ),
    "data/comments.json": json(data.comments),
    "data/comments.csv": csv(
      data.comments.flatMap((t) =>
        t.comments.map((c) => ({
          thread_id: t.id,
          section: names.section(t.section_id),
          quoted_text: t.quoted_text,
          author: names.person(c.author_id),
          body: c.body,
          created_at: c.created_at,
          state: t.resolved_at ? "resolved" : "open",
          resolved_by: t.resolved_by && names.person(t.resolved_by),
          resolved_at: t.resolved_at,
        })),
      ),
      ["thread_id", "section", "quoted_text", "author", "body", "created_at", "state", "resolved_by", "resolved_at"],
    ),
  };
}

/** The ZIP, with both PDFs and the data inside. All of it comes from one generation. */
export async function buildPackage(stored: VivaData): Promise<Uint8Array> {
  const data = { ...stored, sections: stored.sections.map((s) => ({ ...s, content: limitDepth(s.content) })) };
  const pdf = await vivaPdf(data);
  const paper = await paperPdf(data);
  const files: Zippable = { [PACKAGE_PDF]: [pdf, { level: 0 }], "paper.pdf": [paper, { level: 0 }] };
  for (const [name, content] of Object.entries(dataFiles(data))) files[name] = strToU8(content);
  return zipSync(files, { mtime: new Date(data.generated_at) });
}
