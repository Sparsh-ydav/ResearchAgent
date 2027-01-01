"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { normalizeLink } from "@/lib/sections";
import { noteAtCursor } from "./notes";

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false">
    <path d={d} />
  </svg>
);
const letter = (text: string, className = "") => (
  <span aria-hidden="true" className={`font-display text-xl ${className}`}>
    {text}
  </span>
);

type Tool = {
  name: string;
  /** What the button shows when it isn't its name. */
  face?: React.ReactNode;
  /** Keys that do the same: "Mod" is Command on a Mac and Control elsewhere. */
  keys?: string;
  on?: boolean;
  /** Why it can't be used now. */
  off?: string | false;
  /** Starts a new group. */
  first?: boolean;
  run(): void;
};

type Props = {
  editor: Editor;
  label: string;
  canEdit: boolean;
  onComment(): void;
  onImprove?(): void;
  /** Why no suggestion can be asked for now, other than that nothing is selected. */
  improveOff?: string | false;
  onCite?(): void;
  /** Whether the address of a link is being filled in. */
  linking: boolean;
  onLinking(open: boolean): void;
};

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

function keyLabel(keys: string): string {
  const mac = isMac();
  const names: Record<string, string> = mac ? { Mod: "⌘", Alt: "⌥", Shift: "⇧" } : { Mod: "Ctrl", Alt: "Alt", Shift: "Shift" };
  return keys.split("+").map((k) => names[k] ?? k).join(mac ? "" : "+");
}

/** One stop in the tab order; arrow keys move between the buttons. Readers get only the comment button. */
export function Toolbar({ editor, label, canEdit, onComment, onImprove, improveOff, onCite, linking, onLinking }: Props) {
  const [current, setCurrent] = useState(0);
  const [why, setWhy] = useState({ text: "", left: 0 });
  const bar = useRef<HTMLDivElement>(null);

  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      heading: e.isActive("heading", { level: 2 }),
      subheading: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      bullets: e.isActive("bulletList"),
      numbers: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
      undo: e.can().undo(),
      redo: e.can().redo(),
      selected: !e.state.selection.empty,
      note: noteAtCursor(e.state)?.name,
    }),
  });

  // The reason goes once the cursor moves or something is typed, which is often what it asked for.
  useEffect(() => {
    if (!why.text) return;
    const clear = () => setWhy({ text: "", left: 0 });
    const timer = setTimeout(clear, 8000);
    editor.on("selectionUpdate", clear);
    return () => {
      clearTimeout(timer);
      editor.off("selectionUpdate", clear);
    };
  }, [why, editor]);

  const act = () => editor.chain().focus();
  const formatting: Tool[] = [
    { name: "Text", keys: "Mod+Alt+0", on: !now.heading && !now.subheading && !now.bullets && !now.numbers && !now.quote, run: () => act().clearNodes().run() },
    { name: "Heading", keys: "Mod+Alt+2", on: now.heading, run: () => act().toggleHeading({ level: 2 }).run() },
    { name: "Subheading", keys: "Mod+Alt+3", on: now.subheading, run: () => act().toggleHeading({ level: 3 }).run() },
    { name: "Bold", keys: "Mod+B", first: true, face: letter("B", "font-bold"), on: now.bold, run: () => act().toggleBold().run() },
    { name: "Italic", keys: "Mod+I", face: letter("I", "italic"), on: now.italic, run: () => act().toggleItalic().run() },
    { name: "Link", keys: "Mod+K", face: icon("M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"), on: now.link, run: () => onLinking(true) },
    { name: "Bulleted list", keys: "Mod+Shift+8", first: true, face: icon("M9 6h12M9 12h12M9 18h12M3.5 6h2M3.5 12h2M3.5 18h2"), on: now.bullets, run: () => act().toggleBulletList().run() },
    { name: "Numbered list", keys: "Mod+Shift+7", face: icon("M10 6h11M10 12h11M10 18h11M3 4.5 5 3.5V9M2.8 15.4c.6-1.7 3.4-1.3 2.9.4C5.4 17 3 18.5 3 19.5h3.2"), on: now.numbers, run: () => act().toggleOrderedList().run() },
    { name: "Quote", keys: "Mod+Shift+B", face: icon("M4 4v16M9 7h11M9 12h11M9 17h7"), on: now.quote, run: () => act().toggleBlockquote().run() },
    { name: "Undo", keys: "Mod+Z", first: true, face: icon("M8 4 3.5 8.5 8 13M4 8.5h10a5.5 5.5 0 0 1 0 11H8"), off: !now.undo && "There is nothing to undo.", run: () => act().undo().run() },
    { name: "Redo", keys: "Mod+Shift+Z", face: icon("M16 4l4.5 4.5L16 13M20 8.5H10a5.5 5.5 0 0 0 0 11h6"), off: !now.redo && "There is nothing to redo.", run: () => act().redo().run() },
    ...(onCite ? [{ name: "Cite", first: true, run: onCite }] : []),
  ];
  const tools: Tool[] = [
    ...(canEdit ? formatting : []),
    {
      name: now.note ? `Open ${now.note}` : "Comment",
      keys: "Mod+Alt+M",
      off: !now.selected && !now.note && "Select the words you want to comment on first.",
      run: onComment,
    },
    ...(onImprove ? [{ name: "Improve", off: improveOff || (!now.selected && "Select the words you want a suggestion for first."), run: onImprove }] : []),
  ];

  function onKeyDown(event: KeyboardEvent) {
    const last = tools.length - 1;
    const to = { ArrowRight: current === last ? 0 : current + 1, ArrowLeft: current === 0 ? last : current - 1, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setCurrent(to);
    bar.current?.querySelectorAll("button")[to]?.focus();
  }

  return (
    <div className="workspace-tools">
      <div ref={bar} role="toolbar" aria-label={label} onKeyDown={onKeyDown} className="workspace-toolbar">
        {tools.map(({ name, face, keys, on, off, first, run }, i) => (
          <button
            key={i}
            type="button"
            aria-label={name}
            {...(off && { "aria-description": off })}
            aria-keyshortcuts={keys?.replace("Mod", isMac() ? "Meta" : "Control")}
            data-tip={off || [face && name, keys && keyLabel(keys)].filter(Boolean).join("  ") || undefined}
            data-first={first || undefined}
            aria-pressed={on}
            aria-disabled={off ? true : undefined}
            tabIndex={i === current ? 0 : -1}
            onFocus={() => setCurrent(i)}
            onMouseDown={(event) => event.preventDefault()} // keep the selection in the text
            onClick={(event) => {
              // Under the button, but never past the right end of the toolbar.
              setWhy({ text: off || "", left: Math.max(0, Math.min(event.currentTarget.offsetLeft - bar.current!.scrollLeft, bar.current!.offsetWidth - 440)) });
              if (!off) run();
            }}
            className={face ? "tool" : "tool tool-word"}
          >
            {face ?? name}
          </button>
        ))}
      </div>
      <p role="status" className="tool-why" style={{ left: why.left }}>
        {why.text}
      </p>
      {linking && <LinkForm editor={editor} onDone={() => onLinking(false)} />}
    </div>
  );
}

function LinkForm({ editor, onDone }: { editor: Editor; onDone(): void }) {
  const [link, setLink] = useState(() => String(editor.getAttributes("link").href ?? ""));
  const [error, setError] = useState("");
  const inLink = editor.isActive("link");
  const act = () => editor.chain().focus();

  function cancel() {
    onDone();
    editor.commands.focus();
  }

  function apply(raw: string) {
    const href = normalizeLink(raw);
    if (!href) return setError("Enter a web address, such as https://example.org.");
    if (editor.state.selection.empty && !inLink) {
      act().insertContent({ type: "text", text: raw.trim(), marks: [{ type: "link", attrs: { href } }] }).run();
    } else {
      act().extendMarkRange("link").setLink({ href }).run();
    }
    onDone();
  }

  return (
    <form
      noValidate
      className="flex flex-wrap items-end gap-x-5 gap-y-2 border-t-2 border-ink py-3"
      onSubmit={(event) => {
        event.preventDefault();
        apply(link);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault(); // it doesn't also leave focus mode
        cancel();
      }}
    >
      <div className="min-w-0 grow basis-64">
        <label htmlFor="link-address" className="label">
          Link address
        </label>
        <input
          id="link-address"
          type="url"
          autoFocus
          value={link}
          onChange={(event) => setLink(event.target.value)}
          className="input mt-1"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "link-error" : undefined}
        />
      </div>
      <button type="submit" className="btn-primary">
        Set link
      </button>
      {inLink && (
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            act().extendMarkRange("link").unsetLink().run();
            onDone();
          }}
        >
          Remove link
        </button>
      )}
      <button
        type="button"
        className="btn-secondary"
        onClick={cancel}
      >
        Cancel
      </button>
      {error && (
        <p id="link-error" role="alert" className="field-error w-full">
          {error}
        </p>
      )}
    </form>
  );
}
