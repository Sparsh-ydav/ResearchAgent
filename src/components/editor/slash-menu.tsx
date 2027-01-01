"use client";

import { useEffect, useId, useRef } from "react";
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { useEditorState } from "@tiptap/react";
import { useFloating } from "./floating";

type Item = {
  name: string;
  /** Other words people may type for it. */
  also: string;
  /** What to type to get the same without this menu. */
  typed?: string;
  apply?(editor: Editor, range: { from: number; to: number }): void;
};

const clear = (editor: Editor, range: { from: number; to: number }) => editor.chain().focus().deleteRange(range);

const ITEMS: Item[] = [
  { name: "Text", also: "paragraph plain normal", apply: (e, r) => clear(e, r).clearNodes().run() },
  { name: "Heading", also: "title h2", typed: "##", apply: (e, r) => clear(e, r).setHeading({ level: 2 }).run() },
  { name: "Subheading", also: "heading title h3", typed: "###", apply: (e, r) => clear(e, r).setHeading({ level: 3 }).run() },
  { name: "Bulleted list", also: "list points ul", typed: "-", apply: (e, r) => (e.isActive("bulletList") ? clear(e, r).run() : clear(e, r).toggleBulletList().run()) },
  { name: "Numbered list", also: "list ol", typed: "1.", apply: (e, r) => (e.isActive("orderedList") ? clear(e, r).run() : clear(e, r).toggleOrderedList().run()) },
  { name: "Quote", also: "blockquote quotation", typed: ">", apply: (e, r) => (e.isActive("blockquote") ? clear(e, r).run() : clear(e, r).setBlockquote().run()) },
  { name: "Cite a source", also: "citation reference", apply: (e, r) => clear(e, r).run() },
];

/** Every typed word has to begin some word of an item's names. */
function matching(query: string): Item[] {
  const wanted = query.toLowerCase().split(" ").filter(Boolean);
  return ITEMS.filter(({ name, also }) => {
    const words = `${name} ${also}`.toLowerCase().split(" ");
    return wanted.every((w) => words.some((word) => word.startsWith(w)));
  });
}

/** Where the paragraph with the "/" begins, and the item the arrow keys are on. */
type Open = { from: number; active: number };
const key = new PluginKey<Open | null>("slashMenu");

/** The menu as it stands, or null. It lasts as long as the paragraph holds nothing but "/" and a few words. */
function read(state: EditorState): { range: { from: number; to: number }; items: Item[]; active: number } | null {
  const open = key.getState(state);
  if (!open) return null;
  const { parent } = state.selection.$from;
  const items = matching(parent.textContent.slice(1));
  return { range: { from: open.from, to: open.from + parent.content.size }, items, active: Math.min(open.active, items.length - 1) };
}

/** The start of the paragraph the cursor is in, if that reads "/" and at most a few words. */
function slashAt(state: EditorState): number | null {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type.name !== "paragraph" || $from.parentOffset < 1) return null;
  return /^\/(?! )[^/\n\ufffc]{0,24}$/.test($from.parent.textBetween(0, $from.parent.content.size, undefined, "\ufffc")) ? $from.start() : null;
}

type Options = { ids: string; choose(item: Item): void };

/** Keeps track of the menu and its keys. It never changes the text, whoever edits it. */
const slashPlugin = ({ ids, choose }: Options) =>
  new Plugin<Open | null>({
    key,
    state: {
      init: () => null,
      apply(tr, now, before, state) {
        const change = tr.getMeta(key) as { active: number } | { close: true } | undefined;
        if (change && "close" in change) return null;
        const from = slashAt(state);
        if (from === null) return null;
        if (now) {
          if (tr.mapping.map(now.from, -1) !== from) return null;
          const typed = before.selection.$from.parent.textContent !== state.selection.$from.parent.textContent;
          return { from, active: change ? change.active : typed ? 0 : now.active };
        }
        // It opens only for a "/" that was just typed into an empty paragraph here: not for one that
        // was pasted, brought back by Undo, or written by someone else.
        const local = tr.docChanged && !["rebased", "restored", "history$", "paste"].some((meta) => tr.getMeta(meta) !== undefined) && !/paste|drop/.test(tr.getMeta("uiEvent") ?? "");
        const wasEmpty = before.selection.$from.parent.type.name === "paragraph" && before.selection.$from.parent.content.size === 0;
        return local && wasEmpty && state.selection.$from.parent.textContent === "/" ? { from, active: 0 } : null;
      },
    },
    props: {
      attributes(state): Record<string, string> {
        const menu = read(state);
        if (!menu?.items.length) return {};
        return { "aria-autocomplete": "list", "aria-controls": ids, "aria-activedescendant": `${ids}-${menu.active}` };
      },
      // Not called while an input method is composing, so its own Enter, arrows and Escape are left alone.
      handleKeyDown(view, event) {
        const menu = read(view.state);
        if (!menu?.items.length || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
        const { items, active } = menu;
        const to = { ArrowDown: (active + 1) % items.length, ArrowUp: (active - 1 + items.length) % items.length }[event.key];
        if (to !== undefined) view.dispatch(view.state.tr.setMeta(key, { active: to }));
        else if (event.key === "Enter" || event.key === "Tab") choose(items[active]);
        else if (event.key === "Escape") view.dispatch(view.state.tr.setMeta(key, { close: true }));
        else return false;
        return true;
      },
      handleDOMEvents: {
        blur(view) {
          if (key.getState(view.state)) view.dispatch(view.state.tr.setMeta(key, { close: true }));
          return false;
        },
      },
    },
  });

/** Typing "/" in an empty paragraph offers the kinds of paragraph, and a citation. */
export function SlashMenu({ editor, onCite }: { editor: Editor; onCite(): void }) {
  const ids = useId();
  const latest = useRef(onCite);
  useEffect(() => {
    latest.current = onCite;
  });

  function choose(item: Item) {
    const menu = read(editor.state);
    if (!menu) return;
    item.apply?.(editor, menu.range);
    if (item.name === "Cite a source") latest.current();
  }

  useEffect(() => {
    // First in line, or Enter would already have split the paragraph.
    editor.registerPlugin(slashPlugin({ ids, choose }), (plugin, others) => [plugin, ...others]);
    return () => {
      editor.unregisterPlugin(key);
    };
    // `choose` reads only refs and the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, ids]);

  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const menu = read(e.state);
      return menu && { from: menu.range.from, active: menu.active, names: menu.items.map((i) => i.name) };
    },
  });

  const shown = now !== null && now.names.length > 0;
  const ref = useFloating<HTMLDivElement>(editor, shown ? { from: now.from, to: now.from, prefer: "below" } : null);
  const count = now?.names.length;

  // Where there is little room the list scrolls, and the arrow keys have to bring it along.
  const active = now?.active;
  useEffect(() => {
    const list = ref.current;
    const option = list?.querySelector<HTMLElement>("[aria-selected=true]");
    if (!list || !option) return;
    const [over, under] = [option.offsetTop - list.scrollTop, option.offsetTop + option.offsetHeight - list.scrollTop - list.clientHeight];
    if (over < 0) list.scrollTop += over;
    else if (under > 0) list.scrollTop += under;
  }, [ref, active, shown]);

  return (
    <>
      <p role="status" className="sr-only">
        {count === undefined ? "" : count === 0 ? "Nothing to insert under that name." : `${count} ${count === 1 ? "thing" : "things"} to insert. Use the up and down arrows, then Enter.`}
      </p>
      {shown && (
        <div ref={ref} id={ids} role="listbox" aria-label="Insert" className="slash-menu" onMouseDown={(event) => event.preventDefault()}>
          {now.names.map((name, i) => {
            const item = ITEMS.find((it) => it.name === name)!;
            return (
              <div
                key={name}
                id={`${ids}-${i}`}
                role="option"
                aria-selected={i === now.active}
                onMouseMove={() => i !== now.active && editor.view.dispatch(editor.state.tr.setMeta(key, { active: i }))}
                onClick={() => choose(item)}
              >
                {name}
                {item.typed && <kbd aria-hidden="true">{item.typed}</kbd>}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
