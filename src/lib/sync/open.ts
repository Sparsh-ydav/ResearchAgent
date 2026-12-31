import { collab } from "prosemirror-collab";
import type { Node } from "@tiptap/pm/model";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import type { Json } from "@/lib/database.types";
import type { Pending } from "./session";
import { applySteps, parseDoc, parseSteps } from "./schema";
import { replay, type FetchPage } from "./steps";

/** Where an editor starts: a document the server has (or had), and edits to redo on top of it. */
export type Opening = { doc: Node; version: number; clientId: string; steps: Json[] };

/**
 * Reopens a section with edits a closed tab left behind. They were made on some version of the
 * text, so this rebuilds that version; the session then fetches what came after it and rebases.
 * Throws a PaperError if the edits can't be read, and any other error if the server can't be reached.
 */
export async function openPending(server: { content: unknown; version: number }, pending: Pending, fetchPage: FetchPage): Promise<Opening> {
  const latest = { doc: parseDoc(server.content), version: server.version };
  const doc = await replay(fetchPage, pending.version, pending.version >= latest.version ? latest : undefined);
  applySteps(doc, pending.steps);
  return { doc, ...pending };
}

/** Redoes the edits, as edits the server doesn't have yet. */
export function redo(state: EditorState, steps: Json[]): Transaction {
  const tr = state.tr.setMeta("restored", true).setMeta("addToHistory", false);
  parseSteps(steps, state.schema).forEach((step) => tr.step(step));
  return tr;
}

/** An opening without an editor. */
export function openState({ doc, version, clientId, steps }: Opening): EditorState {
  const state = EditorState.create({ doc, plugins: [collab({ version, clientID: clientId })] });
  return state.apply(redo(state, steps));
}
