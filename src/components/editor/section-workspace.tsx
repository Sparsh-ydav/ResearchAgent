"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent } from "@tiptap/react";
import { openThread, saveSteps } from "@/app/(app)/projects/[id]/paper/actions";
import type { Step } from "@tiptap/pm/transform";
import type { Json, SectionStatus, SuggestionKind } from "@/lib/database.types";
import { formatDateTime } from "@/lib/format";
import { viewerNames, wordLabel, type Member } from "@/lib/sections";
import { createClient } from "@/lib/supabase/client";
import { loadSuggestions, passageProblem } from "@/lib/suggestions";
import { addAnchor, anchoredPassages, newAnchorId, removeAnchor, trimRange, type AnchorName } from "@/lib/sync/marks";
import { parseStepsMessage } from "@/lib/sync/session";
import { stepFetcher } from "@/lib/sync/steps";
import { countWords } from "@/lib/words";
import { CommentsPanel } from "./comments-panel";
import { LostWords } from "./lost-words";
import { draftRange, noteAtCursor, setNotes, type NoteRef } from "./notes";
import { SaveStatus } from "./save-status";
import { StatusControls } from "./status-controls";
import { SuggestionsPanel, type Access, type Ask } from "./suggestions-panel";
import { Toolbar } from "./toolbar";
import { useComments } from "./use-comments";
import { useLiveEditor } from "./use-live-editor";
import { useLoaded } from "./use-loaded";
import { VersionControls } from "./version-controls";
import { useProjectChannel } from "./use-project-channel";

type Facts = { status: SectionStatus; word_count: number; last_edited_at: string | null; last_edited_by: string | null };

type Props = {
  projectId: string;
  section: Facts & { id: string; title: string; version: number; content: Json };
  members: Member[];
  userId: string;
  isProfessor: boolean;
  /** Whether this person can ask for AI suggestions. */
  access: Access;
};

/** One section of the paper: the student writes, everyone else reads along. */
export function SectionWorkspace({ projectId, section, members, userId, isProfessor, access }: Props) {
  const [facts, setFacts] = useState<Facts>(section);
  const [words, setWords] = useState(section.word_count);
  const bar = useRef<HTMLDivElement>(null);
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
    barHeight: () => bar.current?.offsetHeight ?? 0,
    onTooLong: () => setTooLong(true),
    onOpenNote: (note) => openNote(note),
    onNoteShortcut: () => comment(),
  });

  const { threads, failed, unread, refresh: refreshComments, markRead } = useComments(supabase, section.id);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; quote: string } | null>(null);
  const [positions, setPositions] = useState(new Map<string, number>());
  const panel = useRef<HTMLDivElement>(null);

  const { data: suggestions, failed: suggestionsFailed, refresh: refreshSuggestions } = useLoaded(
    useCallback(() => loadSuggestions(supabase, section.id), [supabase, section.id]),
  );
  const [ask, setAsk] = useState<Ask | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  /** The words each suggestion is about, as they are now. Null if they are no longer in one piece. */
  const [originals, setOriginals] = useState(new Map<string, string | null>());
  const applicable = useMemo(
    () => new Set(suggestions?.filter((s) => !s.decision && originals.get(s.id) === s.original).map((s) => s.id)),
    [suggestions, originals],
  );

  /** Brings a comment or suggestion into view beside the text. With `focus`, also takes the keyboard there. */
  function openNote({ id }: NoteRef, focus = false) {
    setActive(id);
    requestAnimationFrame(() => {
      const item = panel.current?.querySelector<HTMLElement>(`[data-note="${id}"]`);
      if (!item || !panel.current) return;
      if (focus) {
        (item.querySelector<HTMLElement>("[aria-expanded]") ?? item).focus({ preventScroll: true });
        item.scrollIntoView({ block: "nearest" });
      } else {
        // On a phone the panel is below the text, so go there. Beside it, only the panel scrolls, and
        // someone who clicked in the text keeps their place.
        if (window.matchMedia("(width < 1024px)").matches) return item.scrollIntoView({ block: "center" });
        panel.current.scrollTop += item.getBoundingClientRect().top - panel.current.getBoundingClientRect().top - 16;
      }
    });
  }

  /** Holds on to the selected words while something is written about them. */
  function holdSelection() {
    const range = editor && trimRange(editor.state.doc, editor.state.selection);
    if (!range) return null;
    editor.view.dispatch(setNotes(editor.state.tr, { draft: range }));
    return { range, quote: editor.state.doc.textBetween(range.from, range.to, " ", " ") };
  }

  /** Starts a comment on the selection, or goes to the note at the cursor. */
  function comment() {
    const note = editor && noteAtCursor(editor.state);
    if (note) return openNote(note, true);
    const held = holdSelection();
    if (!held) return;
    if (!asking) setAsk(null);
    setDraft({ id: newAnchorId(), quote: held.quote });
  }

  function improve() {
    const held = !asking && holdSelection();
    if (!held) return;
    setDraft(null);
    setAsk({ quote: held.quote, problem: passageProblem(editor!.state.doc, held.range) });
  }

  /** Marks the words, saves that like any edit, then asks the model about them. Answers with what went wrong. */
  async function requestSuggestion(kind: SuggestionKind): Promise<string | null> {
    const range = editor && draftRange(editor.state);
    if (!range || !session) return "Those words were deleted. Select some others.";
    const problem = passageProblem(editor.state.doc, range);
    if (problem) return problem;

    const id = newAnchorId();
    const apply = (steps: Step[]) => {
      const tr = editor.state.tr.setMeta("addToHistory", false);
      steps.forEach((step) => tr.step(step));
      return tr;
    };
    const giveUp = (reason: string) => {
      if (editor.isDestroyed) return reason;
      const passage = anchoredPassages(editor.state.doc, "suggestion").get(id)?.[0];
      const tr = apply(removeAnchor(editor.state.doc, "suggestion", id));
      const free = !draftRange(editor.state); // or else a comment was started meanwhile
      editor.view.dispatch(free && passage ? setNotes(tr, { draft: passage }) : tr);
      if (!free) setAsk((now) => now && { ...now, problem: reason });
      return reason;
    };

    setAsking(id);
    try {
      editor.view.dispatch(setNotes(apply(addAnchor(editor.state.doc, range, "suggestion", id)), { draft: null }));
      if (!(await session.flush())) return giveUp("Your latest edits aren't saved yet. Try again once they are.");
      const response = await fetch(`/projects/${projectId}/paper/${section.id}/suggest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, kind }),
      });
      const { error } = (await response.json()) as { error?: string };
      if (error) return giveUp(error);
    } catch {
      return giveUp("We lost the connection. Please try again.");
    } finally {
      setAsking(null);
    }
    setAsk(null);
    await refreshSuggestions();
    openNote({ name: "suggestion", id }, true);
    return null;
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

  /** Puts the cursor at the words a comment or suggestion is about. */
  function showInText(name: AnchorName, id: string) {
    setActive(id);
    const passage = editor && anchoredPassages(editor.state.doc, name).get(id)?.at(-1);
    if (passage) editor.chain().setTextSelection(passage.to).focus().scrollIntoView().run();
  }

  // The text shows open threads, the one being read, and suggestions that wait for a decision.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const shown: NoteRef[] = [
      ...(threads ?? []).map((t) => ({ name: "comment" as const, id: t.id, quiet: !!t.resolved_at })),
      ...(suggestions ?? []).filter((s) => !s.decision).map(({ id }) => ({ name: "suggestion" as const, id })),
      ...(asking ? [{ name: "suggestion" as const, id: asking }] : []),
    ];
    editor.view.dispatch(setNotes(editor.state.tr, { shown, active }));
  }, [editor, threads, suggestions, asking, active]);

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
        else if (event === "suggestions") void refreshSuggestions();
      },
      onJoined() {
        session?.catchUp();
        void refreshFacts();
        void refreshComments();
        void refreshSuggestions();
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
      setOriginals(new Map([...anchoredPassages(editor.state.doc, "suggestion")].map(([id, parts]) => [id, parts.length === 1 ? parts[0].text : null])));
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

  /** After the bar has grown: keeps the line being typed on in view. */
  function keepCursorInView() {
    // The browser first moves the page to make up for the taller bar.
    setTimeout(() => {
      if (!editor || editor.isDestroyed || !editor.view.hasFocus() || editor.view.composing) return;
      editor.view.dispatch(editor.state.tr.scrollIntoView());
    }, 50);
  }
  const lostWords = (
    <LostWords userId={userId} sectionId={section.id} onGrow={keepCursorInView} onDismissed={() => editor?.commands.focus(null, { scrollIntoView: false })} />
  );

  const here = viewerNames(viewers, section.id, members, userId);
  const editedBy = facts.last_edited_by && (members.find((m) => m.user_id === facts.last_edited_by)?.name ?? "a former member");

  return (
    <div className="workspace">
      <div className="workspace-text">
        {phase === "unreadable" ? (
          <>
            <p role="alert" className="font-bold text-red-800">
              The stored text of this section is damaged and can&apos;t be shown. Nothing has been changed. Every edit is still in the project&apos;s record.
            </p>
            {lostWords}
          </>
        ) : (
          <>
            <div ref={bar} className="workspace-bar">
              {isProfessor ? (
                <div className="flex flex-wrap items-center justify-between gap-x-6">
                  {editor && <Toolbar editor={editor} label="Tools" canEdit={false} onComment={comment} />}
                  <p className="py-2 text-base">
                    {status?.broken ? "Live updates have stopped." : connected && !status?.failing ? "Read only. Changes appear as the student types." : "Read only. Reconnecting…"}
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-x-6">
                  {editor && <Toolbar editor={editor} label={`Format ${section.title}`} canEdit onComment={comment} onImprove={improve} />}
                  <SaveStatus
                    status={status}
                    onRetry={() => { session?.retry(); editor?.commands.focus(); }}
                    onSetAside={() => { session?.setAside(); window.location.reload(); }}
                  />
                </div>
              )}
              {lostWords}
            </div>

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
          <VersionControls sectionId={section.id} path={`/projects/${projectId}/paper/${section.id}/versions`} canSave={!isProfessor} session={session} />
          <SuggestionsPanel
            suggestions={suggestions}
            failed={suggestionsFailed}
            members={members}
            isProfessor={isProfessor}
            access={access}
            applicable={applicable}
            active={active}
            ask={ask}
            onAsk={requestSuggestion}
            onCancel={() => {
              setAsk(null);
              endDraft();
              editor?.commands.focus();
            }}
            onShow={(id) => showInText("suggestion", id)}
            onChanged={refreshSuggestions}
          />
          <CommentsPanel
            threads={threads}
            failed={failed}
            unread={unread}
            members={members}
            positions={positions}
            active={active}
            draft={draft && draft.quote}
            onOpen={setActive}
            onShow={(id) => showInText("comment", id)}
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
