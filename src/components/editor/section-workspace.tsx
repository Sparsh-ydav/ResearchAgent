"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent } from "@tiptap/react";
import { openThread, saveSteps } from "@/app/(app)/projects/[id]/paper/actions";
import type { Json, SectionStatus } from "@/lib/database.types";
import { formatDateTime } from "@/lib/format";
import { viewerNames, wordLabel, type Member } from "@/lib/sections";
import { createClient } from "@/lib/supabase/client";
import { addAnchor, anchoredPassages, newAnchorId, trimRange } from "@/lib/sync/marks";
import { parseStepsMessage } from "@/lib/sync/session";
import { stepFetcher } from "@/lib/sync/steps";
import { countWords } from "@/lib/words";
import { CommentsPanel } from "./comments-panel";
import { LostWords } from "./lost-words";
import { draftRange, noteAtCursor, setNotes, type NoteRef } from "./notes";
import { SaveStatus } from "./save-status";
import { StatusControls } from "./status-controls";
import { Toolbar } from "./toolbar";
import { useComments } from "./use-comments";
import { useLiveEditor } from "./use-live-editor";
import { useProjectChannel } from "./use-project-channel";

type Facts = { status: SectionStatus; word_count: number; last_edited_at: string | null; last_edited_by: string | null };

type Props = {
  projectId: string;
  section: Facts & { id: string; title: string; version: number; content: Json };
  members: Member[];
  userId: string;
  isProfessor: boolean;
};

/** One section of the paper: the student writes, everyone else reads along. */
export function SectionWorkspace({ projectId, section, members, userId, isProfessor }: Props) {
  const [facts, setFacts] = useState<Facts>(section);
  const [words, setWords] = useState(section.word_count);
  const [lost, setLost] = useState<string[]>([]);
  const [tooLong, setTooLong] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  const { phase, editor, session, status } = useLiveEditor({
    sectionId: section.id,
    userId,
    canEdit: !isProfessor,
    content: section.content,
    version: section.version,
    fetchPage: useMemo(() => stepFetcher(supabase, section.id), [supabase, section.id]),
    save: (version, clientId, steps) => saveSteps(section.id, version, clientId, steps),
    attributes: isProfessor
      ? { class: "manuscript", role: "textbox", "aria-multiline": "true", "aria-readonly": "true", inputmode: "none", spellcheck: "false", "aria-label": `${section.title}, text, read only`, "aria-describedby": "editing-note" }
      : { class: "manuscript", role: "textbox", "aria-multiline": "true", "aria-label": `${section.title}, text`, "aria-describedby": "editing-note" },
    onLost: (text) => text.trim() && setLost((texts) => [...texts, text]),
    onTooLong: () => setTooLong(true),
    onOpenNote: (note) => openNote(note),
    onNoteShortcut: () => comment(),
  });

  const { threads, failed, unread, refresh: refreshComments, markRead } = useComments(supabase, section.id);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; quote: string } | null>(null);
  const [positions, setPositions] = useState(new Map<string, number>());
  const panel = useRef<HTMLDivElement>(null);

  /** Brings a thread into view beside the text. With `focus`, also takes the keyboard there. */
  function openNote({ id }: NoteRef, focus = false) {
    setActive(id);
    requestAnimationFrame(() => {
      const item = panel.current?.querySelector<HTMLElement>(`[data-thread="${id}"]`);
      if (!item || !panel.current) return;
      if (focus) {
        item.querySelector("button")?.focus({ preventScroll: true });
        item.scrollIntoView({ block: "nearest" });
      } else {
        // Someone who clicked in the text keeps their place in it: only the panel scrolls.
        panel.current.scrollTop += item.getBoundingClientRect().top - panel.current.getBoundingClientRect().top - 16;
      }
    });
  }

  /** Starts a comment on the selection, or goes to the one at the cursor. */
  function comment() {
    if (!editor) return;
    const note = noteAtCursor(editor.state);
    if (note) return openNote(note, true);
    const range = trimRange(editor.state.doc, editor.state.selection);
    if (!range) return;
    editor.view.dispatch(setNotes(editor.state.tr, { draft: range }));
    setDraft({ id: newAnchorId(), quote: editor.state.doc.textBetween(range.from, range.to, " ", " ") });
    panel.current?.scrollTo({ top: 0 });
  }

  function endDraft() {
    setDraft(null);
    if (editor) editor.view.dispatch(setNotes(editor.state.tr, { draft: null }));
  }

  async function submitComment(body: string): Promise<string | null> {
    if (!session || !draft) return "The text is still opening.";
    const { id } = draft;
    const error = await session.annotate({
      build(state) {
        if (anchoredPassages(state.doc, "comment").has(id)) return "done";
        const range = draftRange(state);
        return range && addAnchor(state.doc, range, "comment", id);
      },
      save: (version, clientId, steps) => openThread({ id, sectionId: section.id, body }, version, clientId, steps),
    });
    if (error) return error;
    endDraft();
    await refreshComments();
    openNote({ name: "comment", id }, true);
    return null;
  }

  /** Puts the cursor at a thread's words. */
  function showInText(id: string) {
    const passage = editor && anchoredPassages(editor.state.doc, "comment").get(id)?.at(-1);
    if (passage) editor.chain().setTextSelection(passage.to).focus().scrollIntoView().run();
  }

  // The text shows open threads, and the one being read.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const shown: NoteRef[] = (threads ?? []).map((t) => ({ name: "comment", id: t.id, quiet: !!t.resolved_at }));
    editor.view.dispatch(setNotes(editor.state.tr, { shown, active }));
  }, [editor, threads, active]);

  const request = useRef(0);
  const refreshFacts = useCallback(async () => {
    const mine = ++request.current;
    const { data } = await supabase
      .from("sections")
      .select("status, word_count, last_edited_at, last_edited_by")
      .eq("id", section.id)
      .maybeSingle();
    if (data && mine === request.current) setFacts(data);
  }, [supabase, section.id]);

  const { viewers, connected } = useProjectChannel(
    projectId,
    {
      onEvent(event, payload) {
        if (event === "steps") {
          const message = parseStepsMessage(payload, section.id);
          if (!message) return;
          session?.remote(message);
          void refreshFacts();
        } else if (event === "sections") void refreshFacts();
        else if (event === "comments") void refreshComments();
      },
      onJoined() {
        session?.catchUp();
        void refreshFacts();
        void refreshComments();
      },
    },
    userId,
    section.id,
  );

  useEffect(() => {
    if (!editor) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const count = () => {
      timer = undefined;
      setWords(countWords(editor.getJSON()));
      setPositions(new Map([...anchoredPassages(editor.state.doc, "comment")].map(([id, [{ from }]]) => [id, from])));
    };
    const onUpdate = () => {
      setTooLong(false);
      timer ??= setTimeout(count, 300);
    };
    count();
    editor.on("update", onUpdate);
    return () => {
      clearTimeout(timer);
      editor.off("update", onUpdate);
    };
  }, [editor]);

  const here = viewerNames(viewers, section.id, members, userId);
  const editedBy = facts.last_edited_by && (members.find((m) => m.user_id === facts.last_edited_by)?.name ?? "a former member");

  return (
    <div className="workspace">
      <div className="workspace-text">
        {phase === "unreadable" ? (
          <p role="alert" className="font-bold text-red-800">
            The stored text of this section is damaged and can&apos;t be shown. Nothing has been changed. Every edit is still in the project&apos;s record.
          </p>
        ) : (
          <>
            <div className="workspace-bar">
              {isProfessor ? (
                <div className="flex flex-wrap items-center justify-between gap-x-6">
                  {editor && <Toolbar editor={editor} label="Tools" canEdit={false} onComment={comment} />}
                  <p className="py-2 text-base">
                    {status?.broken ? "Live updates have stopped." : connected && !status?.failing ? "Read only. Changes appear as the student types." : "Read only. Reconnecting…"}
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-x-6">
                  {editor && <Toolbar editor={editor} label={`Format ${section.title}`} canEdit onComment={comment} />}
                  <SaveStatus status={status} onRetry={() => { session?.retry(); editor?.commands.focus(); }} />
                </div>
              )}
            </div>

            <LostWords texts={lost} onDismiss={() => { setLost([]); editor?.commands.focus(); }} />
            {status?.broken && (
              <p role="alert" className="mb-6 font-bold text-red-800">
                An edit arrived that can&apos;t be read, so this page has stopped updating.
                {status.unsent ? " Copy any words you still need, then reload the page." : " Reload the page to try again."}
              </p>
            )}
            {tooLong && (
              <p role="alert" className="mb-6 font-bold text-red-800">
                That is too much text for one section, so it was left out. Split it over several sections.
              </p>
            )}
            <p id="editing-note" className={!isProfessor && facts.status === "approved" ? "mb-6 border-y-2 border-ink py-3" : "sr-only"}>
              {!isProfessor &&
                (facts.status === "approved"
                  ? "This section is approved. If you change the text, it goes back to drafting and needs approval again. "
                  : "Your text saves by itself. ")}
              <span className="sr-only">Select text and press Control or Command, Alt and M to comment on it, or to go to the comment at the cursor.</span>
            </p>

            {editor ? <EditorContent editor={editor} /> : <p>{phase === "restoring" ? "Bringing back your unsaved edits…" : "Opening the text…"}</p>}
            {isProfessor && editor && words === 0 && <p>Nothing written yet.</p>}
          </>
        )}
      </div>

      <div ref={panel} className="workspace-side">
        <div className="workspace-facts">
          <StatusControls sectionId={section.id} status={facts.status} words={words} isProfessor={isProfessor} session={session} onChanged={refreshFacts} />
          <dl className="grid gap-3">
            <div>
              <dt className="font-bold">Length</dt>
              <dd data-testid="word-count">{wordLabel(words)}</dd>
            </div>
            <div>
              <dt className="font-bold">Last edited</dt>
              <dd className="[overflow-wrap:anywhere]">{facts.last_edited_at ? `${formatDateTime(facts.last_edited_at)}${editedBy ? `, ${editedBy}` : ""}` : "Not yet"}</dd>
            </div>
            <div>
              <dt className="font-bold">Viewing now</dt>
              <dd data-testid="viewers" className="[overflow-wrap:anywhere]">
                {here.length ? here.join(", ") : "Connecting…"}
              </dd>
            </div>
          </dl>
        </div>
        <div className="workspace-notes">
          <CommentsPanel
            threads={threads}
            failed={failed}
            unread={unread}
            members={members}
            positions={positions}
            active={active}
            draft={draft && draft.quote}
            onOpen={setActive}
            onShow={showInText}
            onRead={markRead}
            onChanged={refreshComments}
            onSubmit={submitComment}
            onCancel={() => {
              endDraft();
              editor?.commands.focus();
            }}
          />
        </div>
      </div>
    </div>
  );
}
