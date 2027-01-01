/** Edits that exist only here. The editor on screen reports itself; closed ones left a record in this browser. */

type Report = { unsent: boolean; kept: boolean };
const editors = new Map<object, Report>();

/** Keeps one editor's state known for as long as it is on screen. */
export function reportEditor(editor: object, report: Report | null) {
  if (report) editors.set(editor, report);
  else editors.delete(editor);
}

/** Counts the edits kept in this browser for a person. The records are written by src/lib/sync/tabs.ts. */
export function unsavedEdits(userId: string): { edits: number; waiting: boolean; kept: boolean } {
  let edits = 0;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(`researchmate:unsent:${userId}:`)) continue;
      const record = JSON.parse(localStorage.getItem(key) ?? "null") as { steps?: unknown } | null;
      if (Array.isArray(record?.steps)) edits += record.steps.length;
    }
  } catch {
    // Storage is blocked. The editor on screen still knows.
  }
  const open = [...editors.values()].filter((e) => e.unsent);
  return { edits, waiting: edits > 0 || open.length > 0, kept: open.every((e) => e.kept) };
}

/** The text of this page: the paper, and whatever is typed in its forms. */
export function wordsOnPage(): string {
  const main = document.getElementById("main");
  if (!main) return "";
  const papers = [...main.querySelectorAll<HTMLElement>(".ProseMirror")].map((paper) => paper.innerText);
  const fields = [...main.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>("textarea, input[type=text], input:not([type])")]
    .filter((field) => field.value.trim() && !field.readOnly)
    .map((field) => `${field.labels?.[0]?.textContent?.trim() ?? "Text"}: ${field.value}`);
  return [...papers, ...fields].map((text) => text.trim()).filter(Boolean).join("\n\n");
}
