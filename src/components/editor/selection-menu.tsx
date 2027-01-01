"use client";

import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { useEditorState } from "@tiptap/react";
import { useFloating } from "./floating";

type Props = { editor: Editor; canEdit: boolean; onComment(): void; onImprove?(): void; onLink?(): void };

/**
 * The most used tools right at the selected words. Hidden from the keyboard and from screen readers:
 * they have the same tools, under the same names, in the toolbar. Not shown for a selection made by
 * touch, where the system puts its own menu.
 */
export function SelectionMenu({ editor, canEdit, onComment, onImprove, onLink }: Props) {
  const [held, setHeld] = useState(false);
  const [touch, setTouch] = useState(false);
  const [dismissed, setDismissed] = useState("");

  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection, doc } = e.state;
      const { from, to } = selection;
      const words = selection instanceof TextSelection && !selection.empty && doc.textBetween(from, to, " ", " ").trim() !== "";
      return { from, to, shown: words && e.isFocused, bold: e.isActive("bold"), italic: e.isActive("italic"), link: e.isActive("link") };
    },
  });

  useEffect(() => {
    const dom = editor.view.dom;
    const onDown = (event: PointerEvent) => {
      setTouch(event.pointerType === "touch");
      setHeld(true);
    };
    const onUp = () => setHeld(false);
    const onKey = (event: KeyboardEvent) => {
      const { from, to } = editor.state.selection;
      if (event.key === "Escape") setDismissed(`${from} ${to}`);
    };
    const onSelect = () => setDismissed("");
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("keydown", onKey);
    editor.on("selectionUpdate", onSelect);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("dragend", onUp);
    return () => {
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("keydown", onKey);
      editor.off("selectionUpdate", onSelect);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("dragend", onUp);
    };
  }, [editor]);

  const shown = now.shown && !held && !touch && dismissed !== `${now.from} ${now.to}`;
  const ref = useFloating<HTMLDivElement>(editor, shown ? { from: now.from, to: now.to, prefer: "above" } : null);
  if (!shown) return null;

  const act = () => editor.chain().focus(null, { scrollIntoView: false });
  const tools = [
    ...(canEdit
      ? [
          { name: "Bold", on: now.bold, run: () => act().toggleBold().run() },
          { name: "Italic", on: now.italic, run: () => act().toggleItalic().run() },
          ...(onLink ? [{ name: "Link", on: now.link, run: onLink }] : []),
        ]
      : []),
    { name: "Comment", on: false, run: onComment },
    ...(canEdit && onImprove ? [{ name: "Improve", on: false, run: onImprove }] : []),
  ];

  return (
    // Pressing it must not move the selection or take the keyboard out of the text.
    <div ref={ref} className="selection-menu" data-testid="selection-menu" aria-hidden="true" onMouseDown={(event) => event.preventDefault()}>
      {tools.map(({ name, on, run }) => (
        <button key={name} type="button" tabIndex={-1} data-on={on || undefined} data-tool={name.toLowerCase()} onClick={run}>
          {name}
        </button>
      ))}
    </div>
  );
}
