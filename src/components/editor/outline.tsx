"use client";

import { useEffect, useRef } from "react";
import { useLinkStatus } from "next/link";
import Link from "@/components/link";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { UnreadBadge } from "@/components/unread";
import { wordLabel } from "@/lib/sections";
import { useFromText, wordsIn, type OutlineSection } from "./outline-live";
import { StatusMark } from "./status-mark";

type Heading = { level: number; text: string };

function eachHeading(doc: Node, visit: (node: Node, pos: number) => void) {
  doc.descendants((node, pos) => {
    if (node.type.name === "heading") visit(node, pos);
    return !node.isTextblock;
  });
}

function headingsIn(doc: Node): Heading[] {
  const found: Heading[] = [];
  eachHeading(doc, (node) => found.push({ level: Number(node.attrs.level), text: node.textContent.trim() }));
  return found;
}

const sameHeadings = (a: Heading[], b: Heading[]) => a.length === b.length && a.every((h, i) => h.level === b[i].level && h.text === b[i].text);
const NO_HEADINGS: Heading[] = [];

/** Where the nth heading is now. The list on screen may be a moment behind the text. */
export function headingAt(doc: Node, index: number): { pos: number; end: number } | null {
  let at: { pos: number; end: number } | null = null;
  let i = 0;
  eachHeading(doc, (node, pos) => {
    if (i++ === index) at = { pos, end: pos + node.nodeSize - 1 };
  });
  return at;
}

type Props = {
  projectId: string;
  sectionId: string;
  sections: OutlineSection[];
  /** Unread comments per section. */
  unread: Record<string, number>;
  editor: Editor | null;
  /** The text as stored, for until the editor has started. */
  still: Node | null;
  onJump(heading: number): void;
};

/** The whole paper at a glance: every section in order, and the headings of the one that is open. */
export function Outline({ projectId, sectionId, sections, unread, editor, still, onJump }: Props) {
  const saved = sections.find((s) => s.id === sectionId)?.word_count ?? 0;
  const live = useFromText(editor, wordsIn, saved);
  const headings = useFromText(editor, headingsIn, () => (still ? headingsIn(still) : NO_HEADINGS), sameHeadings);

  // In a long paper the open section may be far down the list.
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const scroller = list.current?.parentElement;
      const item = list.current?.querySelector("[data-current]");
      if (!scroller || !item) return;
      const below = item.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom;
      if (below > 0) scroller.scrollTop += below + 80;
    });
    return () => cancelAnimationFrame(frame);
  }, [sectionId]);

  return (
    <>
      <ol ref={list} aria-label="Sections of the paper" className="outline-list">
        {sections.map((section, i) => {
          const current = section.id === sectionId;
          const words = current && editor ? live : section.word_count;
          return (
            <li key={section.id} className="outline-item" data-current={current || undefined}>
              <Link href={`/projects/${projectId}/paper/${section.id}`} aria-current={current ? "page" : undefined} className="outline-link">
                <span className="outline-title">
                  <span aria-hidden="true" className="outline-number">
                    {i + 1}
                  </span>
                  <span className="min-w-0">{section.title}</span>
                </span>
                <span className="outline-facts">
                  <span className="outline-status">
                    <StatusMark status={section.status} />
                  </span>
                  <span>
                    {section.word_goal ? (
                      <>
                        {words.toLocaleString("en-GB")} of {section.word_goal.toLocaleString("en-GB")}
                        <span className="sr-only"> words</span>
                      </>
                    ) : (
                      wordLabel(words)
                    )}
                  </span>
                  <UnreadBadge count={unread[section.id] ?? 0} of="" />
                  <Opening />
                </span>
              </Link>
              {current && headings.length > 0 && (
                <ul aria-label={`Headings in ${section.title}`} className="outline-headings">
                  {headings.map(({ level, text }, at) => (
                    <li key={at}>
                      <button type="button" onClick={() => onJump(at)} data-level={level}>
                        <span>{text || "Heading without words"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      <div className="outline-more">
        <Link href={`/projects/${projectId}/read`} className="btn-secondary text-base">
          Read the whole paper
        </Link>
        <Link href={`/projects/${projectId}`} className="btn-secondary text-base">
          Add or move sections
        </Link>
      </div>
    </>
  );
}

/** Says that a section is on its way while the one before it stays on screen. */
function Opening() {
  return useLinkStatus().pending ? <span className="font-bold">Opening…</span> : null;
}
