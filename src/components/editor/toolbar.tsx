"use client";

import { useRef, useState, type KeyboardEvent } from "react";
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

type Tool = { name: string; face?: React.ReactNode; on?: boolean; off?: boolean; run(): void };

/** One stop in the tab order; arrow keys move between the buttons. Readers get only the comment button. */
export function Toolbar({ editor, label, canEdit, onComment, onImprove }: { editor: Editor; label: string; canEdit: boolean; onComment(): void; onImprove?(): void }) {
  const [current, setCurrent] = useState(0);
  const [link, setLink] = useState<string | null>(null);
  const [linkError, setLinkError] = useState("");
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

  const act = () => editor.chain().focus();
  const formatting: Tool[] = [
    { name: "Heading", face: letter("H", "font-bold"), on: now.heading, run: () => act().toggleHeading({ level: 2 }).run() },
    { name: "Subheading", face: letter("h", "font-bold"), on: now.subheading, run: () => act().toggleHeading({ level: 3 }).run() },
    { name: "Bold", face: letter("B", "font-bold"), on: now.bold, run: () => act().toggleBold().run() },
    { name: "Italic", face: letter("I", "italic"), on: now.italic, run: () => act().toggleItalic().run() },
    { name: "Bulleted list", face: icon("M9 6h12M9 12h12M9 18h12M3.5 6h2M3.5 12h2M3.5 18h2"), on: now.bullets, run: () => act().toggleBulletList().run() },
    { name: "Numbered list", face: icon("M10 6h11M10 12h11M10 18h11M3 4.5 5 3.5V9M2.8 15.4c.6-1.7 3.4-1.3 2.9.4C5.4 17 3 18.5 3 19.500h3.2"), on: now.numbers, run: () => act().toggleOrderedList().run() },
    { name: "Quote", face: icon("M4 4v16M9 7h11M9 12h11M9 17h7"), on: now.quote, run: () => act().toggleBlockquote().run() },
    {
      name: "Link",
      face: icon("M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.400l-1.2 1.200M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.400l1.2-1.2"),
      on: now.link,
      run: () => {
        setLinkError("");
        setLink(String(editor.getAttributes("link").href ?? ""));
      },
    },
    { name: "Undo", face: icon("M8 4 3.5 8.5 8 13M4 8.500h10a5.5 5.5 0 0 1 0 11H8"), off: !now.undo, run: () => act().undo().run() },
    { name: "Redo", face: icon("M16 4l4.5 4.500L16 13M20 8.500H10a5.5 5.5 0 0 0 0 11h6"), off: !now.redo, run: () => act().redo().run() },
  ];
  const tools: Tool[] = [
    ...(canEdit ? formatting : []),
    { name: now.note ? `Open ${now.note}` : "Comment", off: !now.selected && !now.note, run: onComment },
    ...(onImprove ? [{ name: "Improve", off: !now.selected, run: onImprove }] : []),
  ];

  function onKeyDown(event: KeyboardEvent) {
    const last = tools.length - 1;
    const to = { ArrowRight: current === last ? 0 : current + 1, ArrowLeft: current === 0 ? last : current - 1, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setCurrent(to);
    bar.current?.querySelectorAll("button")[to]?.focus();
  }

  function applyLink(raw: string) {
    const href = normalizeLink(raw);
    if (!href) {
      setLinkError("Enter a web address, such as https://example.org.");
      return;
    }
    if (editor.state.selection.empty && !now.link) {
      act().insertContent({ type: "text", text: raw.trim(), marks: [{ type: "link", attrs: { href } }] }).run();
    } else {
      act().extendMarkRange("link").setLink({ href }).run();
    }
    setLink(null);
  }

  return (
    <div>
      <div ref={bar} role="toolbar" aria-label={label} onKeyDown={onKeyDown} className="flex flex-wrap">
        {tools.map(({ name, face, on, off, run }, i) => (
          <button
            key={i}
            type="button"
            title={face ? name : undefined}
            aria-label={face ? name : undefined}
            aria-pressed={on}
            aria-disabled={off || undefined}
            tabIndex={i === current ? 0 : -1}
            onFocus={() => setCurrent(i)}
            onMouseDown={(event) => event.preventDefault()} // keep the selection in the text
            onClick={() => !off && run()}
            className={face ? "tool" : "tool tool-word"}
          >
            {face ?? name}
          </button>
        ))}
      </div>

      {link !== null && (
        <form
          noValidate
          className="flex flex-wrap items-end gap-x-5 gap-y-2 border-t-2 border-ink py-3"
          onSubmit={(event) => {
            event.preventDefault();
            applyLink(link);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            setLink(null);
            editor.commands.focus();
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
              aria-invalid={linkError ? true : undefined}
              aria-describedby={linkError ? "link-error" : undefined}
            />
          </div>
          <button type="submit" className="btn-primary">
            Set link
          </button>
          {now.link && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                act().extendMarkRange("link").unsetLink().run();
                setLink(null);
              }}
            >
              Remove link
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setLink(null);
              editor.commands.focus();
            }}
          >
            Cancel
          </button>
          {linkError && (
            <p id="link-error" role="alert" className="field-error w-full">
              {linkError}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
