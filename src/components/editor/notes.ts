import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { anchoredPassages, anchorsAt, dropAnchors, type AnchorName, type Range } from "@/lib/sync/marks";

/** Something anchored in the text. Quiet ones, such as resolved comments, aren't highlighted. */
export type NoteRef = { name: AnchorName; id: string; quiet?: boolean };

type Notes = {
  /** The passage a new comment will be about. It moves with the text while the comment is written. */
  draft: Range | null;
  shown: NoteRef[];
  active: string | null;
  decorations: DecorationSet;
};

const key = new PluginKey<Notes>("notes");

function decorate(state: EditorState, { draft, shown, active }: Omit<Notes, "decorations">): DecorationSet {
  const decorations: Decoration[] = [];
  for (const name of new Set(shown.map((n) => n.name))) {
    const passages = anchoredPassages(state.doc, name);
    for (const note of shown) {
      if (note.name !== name || (note.quiet && note.id !== active)) continue;
      for (const { from, to } of passages.get(note.id) ?? []) {
        decorations.push(Decoration.inline(from, to, { class: `note note-${name}${note.id === active ? " note-active" : ""}` }));
      }
    }
  }
  if (draft) decorations.push(Decoration.inline(draft.from, draft.to, { class: "note note-draft" }));
  return DecorationSet.create(state.doc, decorations);
}

/** Changes which notes the text shows. */
export function setNotes(tr: Transaction, change: Partial<Omit<Notes, "decorations">>): Transaction {
  return tr.setMeta(key, change).setMeta("addToHistory", false);
}

export function draftRange(state: EditorState): Range | null {
  return key.getState(state)?.draft ?? null;
}

/** The highlighted note at the cursor, or null when text is selected. */
export function noteAtCursor(state: EditorState): NoteRef | null {
  if (!state.selection.empty) return null;
  return noteAt(state, state.selection.from);
}

function noteAt(state: EditorState, pos: number): NoteRef | null {
  const { shown } = key.getState(state)!;
  return shown.findLast((note) => !note.quiet && anchorsAt(state.doc, pos, note.name).includes(note.id)) ?? null;
}

type Options = {
  canEdit: boolean;
  onOpen(note: NoteRef): void;
  /** The keyboard shortcut: comment on the selection, or go to the comment at the cursor. */
  onShortcut(): void;
};

export const notes = ({ canEdit, onOpen, onShortcut }: Options) =>
  Extension.create({
    name: "notes",
    addProseMirrorPlugins: () => [
      new Plugin<Notes>({
        key,
        state: {
          init: () => ({ draft: null, shown: [], active: null, decorations: DecorationSet.empty }),
          apply(tr, now, _old, state) {
            const change = tr.getMeta(key) as Partial<Notes> | undefined;
            if (!change && !tr.docChanged) return now;
            let draft = now.draft && { from: tr.mapping.map(now.draft.from, 1), to: tr.mapping.map(now.draft.to, -1) };
            if (draft && draft.from >= draft.to) draft = null;
            const next = { draft, shown: now.shown, active: now.active, ...change };
            return { ...next, decorations: decorate(state, next) };
          },
        },
        props: {
          decorations: (state) => key.getState(state)?.decorations,
          handleClick(view, pos) {
            const note = noteAt(view.state, pos);
            if (note) onOpen(note);
            return false;
          },
          handleKeyDown(_view, event) {
            if (!(event.ctrlKey || event.metaKey) || !event.altKey || event.code !== "KeyM") return false;
            onShortcut();
            return true;
          },
          // A copy must not carry the same comment twice. Text that was cut and pasted keeps its own.
          transformPasted(slice, view, plain) {
            if (plain || (view.dragging as { move?: boolean } | null)?.move) return slice;
            const { shown } = key.getState(view.state)!;
            return dropAnchors(
              slice,
              (name, id) => shown.some((n) => n.name === name && n.id === id) && !anchoredPassages(view.state.doc, name).has(String(id)),
            );
          },
          // A reader's cursor moves through the text, so that they can select it, but nothing they type gets in.
          handleDOMEvents: {
            beforeinput(_view, event) {
              if (!canEdit) event.preventDefault();
              return !canEdit;
            },
          },
        },
      }),
    ],
  });
