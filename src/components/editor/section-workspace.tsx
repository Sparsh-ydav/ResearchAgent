"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { EditorContent } from "@tiptap/react";
import { openThread, saveSteps } from "@/app/(app)/projects/[id]/paper/actions";
import type { Step } from "@tiptap/pm/transform";
import type { Json, SuggestionKind } from "@/lib/database.types";
import { formatDateTime } from "@/lib/format";
import { viewerNames, wordLabel, type Member } from "@/lib/sections";
import { createClient } from "@/lib/supabase/client";
import { loadSuggestions, passageProblem } from "@/lib/suggestions";
import { addAnchor, anchoredPassages, newAnchorId, removeAnchor, trimRange, type AnchorName } from "@/lib/sync/marks";
import { parseDoc } from "@/lib/sync/schema";
import { parseStepsMessage } from "@/lib/sync/session";
import { stepFetcher } from "@/lib/sync/steps";
import { PaperText } from "@/components/paper-text";
import { titleSize } from "@/components/sheet";
import { CitePanel } from "./cite-panel";
import { CommentsPanel } from "./comments-panel";
import { useMedia, useRemembered } from "./focus-mode";
import { LostWords } from "./lost-words";
import { draftRange, noteAtCursor, setNotes, type NoteRef } from "./notes";
import { Outline, headingAt } from "./outline";
import { useFromText, useOutline, wordsIn, type OutlineSection } from "./outline-live";
import { PanelTabs } from "./panel-tabs";
import { SaveStatus } from "./save-status";
import { SectionGuide } from "./section-guide";
import { SelectionMenu } from "./selection-menu";
import { Shortcuts } from "./shortcuts";
import { SlashMenu } from "./slash-menu";
import { StatusControls } from "./status-controls";
import { SuggestionsPanel, type Access, type Ask } from "./suggestions-panel";
import { Toolbar } from "./toolbar";
import { useComments } from "./use-comments";
import { useLiveEditor } from "./use-live-editor";
import { useLoaded } from "./use-loaded";
import { VersionControls } from "./version-controls";
import { useProjectChannel } from "./use-project-channel";
import { WordGoal } from "./word-goal";

type Tab = "comments" | "suggestions" | "sources" | "versions";
const TAB_OF: Record<AnchorName, Tab> = { comment: "comments", suggestion: "suggestions" };

type Props = {
  projectId: string;
  projectTitle: string;
  section: { id: string; version: number; content: Json };
  /** Every section of the paper in order, this one among them. */
  sections: OutlineSection[];
  /** Comments this person hasn't read, per section. */
  unread: Record<string, number>;
  members: Member[];
  userId: string;
  isProfessor: boolean;
  /** Whether this person can ask for AI suggestions. */
  access: Access;
};

/** The section someone went to with the keyboard, who wants to go on in its text. */
let arriving: string | null = null;

const hasWords = (doc: Node) => wordsIn(doc) > 0;
const placesOf = (name: AnchorName) => (doc: Node) => new Map([...anchoredPassages(doc, name)].map(([id, [{ from }]]) => [id, from]));
const commentPlaces = placesOf("comment");
/** Only the order of the comments matters, so typing before one of them is no news. */
const sameOrder = (a: Map<string, number>, b: Map<string, number>) => {
  const order = (m: Map<string, number>) => [...m].sort((x, y) => x[1] - y[1]).map(([id]) => id).join();
  return a.size === b.size && order(a) === order(b);
};
/** The words each suggestion is about, as they are now. Null if they are no longer in one piece. */
const originalWords = (doc: Node) => new Map([...anchoredPassages(doc, "suggestion")].map(([id, parts]) => [id, parts.length === 1 ? parts[0].text : null]));
const sameWords = (a: Map<string, string | null>, b: Map<string, string | null>) => a.size === b.size && [...a].every(([id, text]) => b.has(id) && b.get(id) === text);
const NO_PLACES = new Map<string, number>();
const NO_ORIGINALS = new Map<string, string | null>();

/** One section of the paper: the student writes, everyone else reads along. */
export function SectionWorkspace({ projectId, projectTitle, section, sections: initialSections, unread: initialUnread, members, userId, isProfessor, access }: Props) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [tooLong, setTooLong] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  const { sections, unread: unreadBySection, refresh: refreshFacts, refreshSoon, refreshUnread } = useOutline(supabase, projectId, initialSections, initialUnread);
  const at = sections.findIndex((s) => s.id === section.id);
  const facts = sections[at] ?? initialSections.find((s) => s.id === section.id)!;
  const [previous, next] = [sections[at - 1], at < 0 ? undefined : sections[at + 1]];
  const path = (id: string) => `/projects/${projectId}/paper/${id}`;
  // Somebody removed this section while it was open.
  const gone = at < 0;
  useEffect(() => {
    if (gone) router.refresh();
  }, [gone, router]);

  // Beside the text on wide screens; over it on narrow ones and in focus mode, until it is closed.
  const [focusMode, setFocusMode] = useRemembered("focus", false);
  const [panelOpen, setPanelOpen] = useRemembered("panel", true);
  const wide = useMedia("(width >= 1024px)");
  const phone = useMedia("(width < 768px)");
  const [sheet, setSheet] = useState<"outline" | "panel" | null>(null);
  const [tab, setTab] = useState<Tab>("comments");
  const [seenSources, setSeenSources] = useState(0);
  const [linking, setLinking] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const beside = wide && !focusMode;
  const panelShown = beside ? panelOpen : sheet === "panel";

  function showPanel(to: Tab) {
    setTab(to);
    if (to === "sources") setSeenSources((n) => n || 1);
    if (beside) setPanelOpen(true);
    else setSheet("panel");
  }

  // Shown until the editor has started, so the page opens with its text in place.
  const still = useMemo(() => {
    try {
      return parseDoc(section.content);
    } catch {
      return null; // the editor says so
    }
  }, [section.content]);

  const { phase, editor, session, status } = useLiveEditor({
    sectionId: section.id,
    userId,
    canEdit: !isProfessor,
    content: section.content,
    version: section.version,
    fetchPage: useMemo(() => stepFetcher(supabase, section.id), [supabase, section.id]),
    save: (version, clientId, steps) => saveSteps(section.id, version, clientId, steps),
    attributes: isProfessor
      ? { class: "manuscript", role: "textbox", "aria-multiline": "true", "aria-readonly": "true", inputmode: "none", spellcheck: "false", "aria-label": `${facts.title}, text, read only`, "aria-describedby": "editing-note" }
      : { class: "manuscript", role: "textbox", "aria-multiline": "true", "aria-label": `${facts.title}, text`, "aria-describedby": "editing-note" },
    barHeight,
    onTooLong: () => setTooLong(true),
    // Someone writing who hid the panel, or has no room for it, can put the cursor in marked words undisturbed.
    onOpenNote: (note) => openNote(note, { quietly: !isProfessor && !panelShown }),
    onNoteShortcut: () => comment(),
  });

  /** How much of the top of the window the bars above the text cover. */
  function barHeight() {
    return bar.current ? bar.current.offsetHeight + (parseFloat(getComputedStyle(bar.current).top) || 0) : 0;
  }

  // What sticks below the bars needs to know how tall they are, and they grow with their contents.
  useEffect(() => {
    const measure = () => {
      for (const name of ["head", "bar"]) {
        const height = root.current?.querySelector<HTMLElement>(`.workspace-${name}`)?.offsetHeight ?? 0;
        root.current?.style.setProperty(`--${name}`, `${height}px`);
      }
    };
    // Until the top of the site has scrolled away, there is that much less room beside the text.
    let lifted = -1;
    const lift = () => {
      const top = Math.max(0, root.current?.getBoundingClientRect().top ?? 0);
      if (top !== lifted) root.current?.style.setProperty("--lift", `${(lifted = top)}px`);
    };
    const observer = new ResizeObserver(() => {
      measure();
      lift();
    });
    measure();
    lift();
    root.current?.querySelectorAll(".workspace-head, .workspace-bar").forEach((el) => observer.observe(el));
    window.addEventListener("scroll", lift, { passive: true });
    window.addEventListener("resize", lift);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", lift);
      window.removeEventListener("resize", lift);
    };
  }, []);

  const { threads, failed, unread, refresh: refreshComments, markRead } = useComments(supabase, section.id);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; quote: string } | null>(null);
  const positions = useFromText(editor, commentPlaces, NO_PLACES, sameOrder);
  const panel = useRef<HTMLDivElement>(null);

  const { data: suggestions, failed: suggestionsFailed, refresh: refreshSuggestions } = useLoaded(
    useCallback(() => loadSuggestions(supabase, section.id), [supabase, section.id]),
  );
  const [ask, setAsk] = useState<Ask | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const originals = useFromText(editor, originalWords, NO_ORIGINALS, sameWords);
  const written = useFromText(editor, hasWords, facts.word_count > 0);
  const applicable = useMemo(
    () => new Set(suggestions?.filter((s) => !s.decision && originals.get(s.id) === s.original).map((s) => s.id)),
    [suggestions, originals],
  );

  const [reveal, setReveal] = useState<{ id: string; focus: boolean } | null>(null);
  /** Opens a comment or suggestion in the panel. With `focus`, also takes the keyboard there. */
  function openNote({ name, id }: NoteRef, { focus = false, quietly = false } = {}) {
    setActive(id);
    if (quietly) return setTab(TAB_OF[name]);
    showPanel(TAB_OF[name]);
    setReveal({ id, focus });
  }

  // Once it is drawn. Only the panel scrolls, so someone who clicked in the text keeps their place.
  useEffect(() => {
    const item = reveal && panel.current?.querySelector<HTMLElement>(`[data-note="${reveal.id}"]`);
    if (!item || !panel.current) return;
    if (reveal.focus) {
      (item.querySelector<HTMLElement>("[aria-expanded]") ?? item).focus({ preventScroll: true });
      item.scrollIntoView({ block: "nearest" });
    } else {
      panel.current.scrollTop += item.getBoundingClientRect().top - panel.current.getBoundingClientRect().top - 72;
    }
  }, [reveal]);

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
    if (note) return openNote(note, { focus: true });
    const held = holdSelection();
    if (!held) return;
    if (!asking) setAsk(null);
    setDraft({ id: newAnchorId(), quote: held.quote });
    showPanel("comments");
  }

  const [news, setNews] = useState("");
  /** Where the sources lie over the text, one citation closes them and the writing goes on after it. */
  function afterCiting(message: string) {
    setSheet(null);
    setNews(message);
    requestAnimationFrame(() => editor?.commands.focus());
  }

  function cite() {
    setNews("");
    setSeenSources((n) => Math.max(n, 1) + 1);
    showPanel("sources");
  }

  function improve() {
    const held = !asking && holdSelection();
    if (!held) return;
    setDraft(null);
    setAsk({ quote: held.quote, problem: passageProblem(editor!.state.doc, held.range) });
    showPanel("suggestions");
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
    openNote({ name: "suggestion", id }, { focus: true });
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
    openNote({ name: "comment", id }, { focus: true });
    return null;
  }

  /** Puts the cursor at the words a comment or suggestion is about. */
  function showInText(name: AnchorName, id: string) {
    setActive(id);
    setSheet(null);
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

  const { viewers, connected } = useProjectChannel(
    projectId,
    {
      onEvent(event, payload) {
        if (event === "steps") {
          refreshSoon();
          const message = parseStepsMessage(payload, section.id);
          if (message) session?.remote(message);
        } else if (event === "sections") void refreshFacts();
        else if (event === "comments") {
          void refreshComments();
          void refreshUnread();
        }
        else if (event === "suggestions") void refreshSuggestions();
        // Drawn by the server: who is in the project, and whether it still exists.
        else if (event === "members" || event === "project") router.refresh();
      },
      onJoined() {
        session?.catchUp();
        void refreshFacts();
        void refreshComments();
        void refreshUnread();
        void refreshSuggestions();
      },
    },
    userId,
    section.id,
  );

  // Too much text is only news until the next change.
  useEffect(() => {
    if (!editor || !tooLong) return;
    const clear = () => setTooLong(false);
    editor.on("update", clear);
    return () => void editor.off("update", clear);
  }, [editor, tooLong]);

  /** Takes the keyboard back to the text, where it was. */
  function toText() {
    editor?.commands.focus(null, { scrollIntoView: false });
  }

  useEffect(() => {
    if (!editor || arriving !== section.id) return;
    arriving = null;
    editor.commands.focus("start", { scrollIntoView: false });
  }, [editor, section.id]);

  function jumpTo(heading: number) {
    const found = editor && headingAt(editor.state.doc, heading);
    if (!found) return;
    setSheet(null);
    // After the sheet over the text is gone.
    requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      editor.chain().setTextSelection(found.end).focus(null, { scrollIntoView: false }).run();
      const top = (editor.view.nodeDOM(found.pos) as HTMLElement).getBoundingClientRect().top;
      window.scrollBy({ top: top - barHeight() - 24 });
    });
  }

  function toggleFocusMode(on: boolean) {
    setSheet(null);
    setFocusMode(on);
    toText();
  }

  const opener = useRef<HTMLElement | null>(null);
  function openSheet(which: "outline" | "panel", event: React.MouseEvent<HTMLElement>) {
    opener.current = event.currentTarget;
    setSheet(which);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`#workspace-${which} .workspace-close`)?.focus());
  }
  function closeSheet() {
    setSheet(null);
    const back = opener.current;
    opener.current = null;
    // Not at once: what is behind the sheet can't take the focus until it is gone.
    requestAnimationFrame(() => (back?.isConnected && back.offsetParent ? back.focus() : toText()));
  }

  /** What was open when the key went down: a menu over the text, a dialog or a sheet closes before focus mode ends. */
  const openBefore = useRef(false);
  function onKey(event: KeyboardEvent) {
    const mod = event.ctrlKey || event.metaKey;
    if (event.key === "Escape") {
      // The editor claims every Escape, even one it has no use for.
      const inText = !!editor?.view.dom.contains(event.target as globalThis.Node);
      if (shortcuts || (event.defaultPrevented && !inText)) return;
      if (sheet) closeSheet();
      else if (focusMode && !openBefore.current) toggleFocusMode(false);
    } else if (event.altKey && !mod && !event.shiftKey && (event.key === "PageDown" || event.key === "PageUp")) {
      const to = event.key === "PageDown" ? next : previous;
      event.preventDefault();
      if (!to) return;
      arriving = to.id;
      router.push(path(to.id));
    } else if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k" && !isProfessor && editor?.view.hasFocus()) {
      event.preventDefault();
      setLinking(true);
    } else if (mod && event.key === "/") {
      event.preventDefault();
      setShortcuts(true);
    }
  }
  const latestKey = useRef(onKey);
  useEffect(() => {
    latestKey.current = onKey;
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => latestKey.current(event);
    const before = () => {
      openBefore.current = !!document.querySelector(".slash-menu, .selection-menu, .workspace-sheet, dialog[open]");
    };
    window.addEventListener("keydown", before, true);
    window.addEventListener("keydown", listener);
    return () => {
      window.removeEventListener("keydown", before, true);
      window.removeEventListener("keydown", listener);
    };
  }, []);

  /** After the bar has grown: keeps the line being typed on in view. */
  function keepCursorInView() {
    // The browser first moves the page to make up for the taller bar.
    setTimeout(() => {
      if (!editor || editor.isDestroyed || !editor.view.hasFocus() || editor.view.composing) return;
      editor.view.dispatch(editor.state.tr.scrollIntoView());
    }, 50);
  }
  const lostWords = (
    <LostWords userId={userId} sectionId={section.id} onGrow={keepCursorInView} onDismissed={toText} />
  );

  const here = viewerNames(viewers, section.id, members, userId);
  const editedBy = facts.last_edited_by && (members.find((m) => m.user_id === facts.last_edited_by)?.name ?? "a former member");

  const waiting = suggestions?.filter((s) => !s.decision).length;
  const covered = phone && sheet !== null;
  const words = facts.word_count;

  return (
    <div ref={root} className="workspace" data-focus={focusMode || undefined} data-panel={panelOpen ? "open" : "closed"}>
      <div className="workspace-head" inert={covered}>
        <Link href={`/projects/${projectId}`} className="workspace-back">
          {projectTitle}
        </Link>
        <StatusControls sectionId={section.id} status={facts.status} written={written} isProfessor={isProfessor} session={session} onChanged={refreshFacts} />
        <div className="workspace-views">
          <button type="button" className="btn-secondary text-base" onClick={() => toggleFocusMode(true)}>
            Focus
          </button>
          <button type="button" className="btn-secondary text-base" aria-expanded={panelOpen} aria-controls="workspace-panel" onClick={() => setPanelOpen(!panelOpen)}>
            {panelOpen ? "Hide panel" : "Show panel"}
          </button>
        </div>
      </div>

      <div ref={bar} className="workspace-bar" inert={covered}>
        {phase !== "unreadable" && (
          <div className="workspace-bar-row">
            {editor && (
              <Toolbar
                editor={editor}
                label={isProfessor ? "Tools" : `Format ${facts.title}`}
                canEdit={!isProfessor}
                onComment={comment}
                onImprove={isProfessor ? undefined : improve}
                improveOff={asking !== null && "Wait for the suggestion you just asked for."}
                onCite={isProfessor ? undefined : cite}
                linking={linking}
                onLinking={setLinking}
              />
            )}
            <div className="workspace-saved">
              {isProfessor ? (
                <p className="text-base">
                  {status?.broken ? "Live updates have stopped." : connected && !status?.failing ? "Read only. Changes appear as the student types." : "Read only. Reconnecting…"}
                </p>
              ) : (
                <SaveStatus
                  status={status}
                  onRetry={() => { session?.retry(); editor?.commands.focus(); }}
                  onSetAside={() => { session?.setAside(); window.location.reload(); }}
                />
              )}
            </div>
            {focusMode && (
              <button type="button" className="btn-secondary text-base" onClick={() => toggleFocusMode(false)}>
                Leave focus mode
              </button>
            )}
          </div>
        )}
        {lostWords}
      </div>

      <div className="workspace-body">
        <nav id="workspace-outline" aria-label="Outline" className={`workspace-outline ${sheet === "outline" ? "workspace-sheet" : ""}`}>
          <div className="workspace-sheet-head">
            <h2 className="font-bold">Outline</h2>
            <button type="button" className="workspace-close btn-secondary" onClick={closeSheet}>
              Close<span className="sr-only"> the outline</span>
            </button>
          </div>
          <Outline projectId={projectId} sectionId={section.id} sections={sections} unread={unreadBySection} editor={editor} still={still} onJump={jumpTo} />
        </nav>

        <div className="workspace-page" inert={covered}>
          <div className="workspace-measure">
            <h1 className="page-title" data-long={titleSize(facts.title)}>
              {facts.title}
            </h1>
            {phase === "unreadable" ? (
              <p role="alert" className="font-sans text-lg font-bold text-red-800">
                The stored text of this section is damaged and can&apos;t be shown. Nothing has been changed. Every edit is still in the project&apos;s record.
              </p>
            ) : (
              <>
                <div className="font-sans text-lg">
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
                  <Guide editor={editor} title={facts.title} saved={words} canEdit={!isProfessor} />
                </div>

                {editor ? (
                  <EditorContent editor={editor} />
                ) : still && phase !== "restoring" ? (
                  <PaperText doc={still} />
                ) : (
                  <p className="font-sans text-lg">{phase === "restoring" ? "Bringing back your unsaved edits…" : "Opening the text…"}</p>
                )}
                {isProfessor && editor && !written && <p className="font-sans text-lg">Nothing written yet.</p>}
              </>
            )}

            <nav aria-label="Sections before and after" className="workspace-turn">
              {previous && (
                <Link href={path(previous.id)} aria-keyshortcuts="Alt+PageUp">
                  <span>Previous section</span>
                  <strong>{previous.title}</strong>
                </Link>
              )}
              {next ? (
                <Link href={path(next.id)} aria-keyshortcuts="Alt+PageDown" className="workspace-next">
                  <span>Next section</span>
                  <strong>{next.title}</strong>
                </Link>
              ) : (
                <Link href={`/projects/${projectId}/read`} className="workspace-next">
                  <span>That was the last section</span>
                  <strong>Read the whole paper</strong>
                </Link>
              )}
            </nav>
          </div>
        </div>

        <aside id="workspace-panel" ref={panel} aria-label="Comments, suggestions, sources and versions" className={`workspace-panel ${sheet === "panel" && !beside ? "workspace-sheet" : ""}`}>
          <div className="workspace-sheet-head">
            <p className="font-bold">Beside the text</p>
            <button type="button" className="workspace-close btn-secondary" onClick={closeSheet}>
              Close<span className="sr-only"> this panel</span>
            </button>
          </div>
          <PanelTabs
            label="Beside the text"
            current={tab}
            onSelect={(to) => {
              setTab(to);
              if (to === "sources") setSeenSources((n) => n || 1);
            }}
            tabs={[
              {
                id: "comments",
                label: "Comments",
                count: threads?.filter((t) => !t.resolved_at).length,
                of: "open",
                body: (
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
                    onRead={(id) => void markRead(id).then(refreshUnread)}
                    onChanged={refreshComments}
                    onSubmit={submitComment}
                    onCancel={() => {
                      endDraft();
                      setSheet(null);
                      editor?.commands.focus();
                    }}
                  />
                ),
              },
              {
                id: "suggestions",
                label: "Suggestions",
                count: waiting,
                of: "waiting",
                body: (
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
                      setSheet(null);
                      editor?.commands.focus();
                    }}
                    onShow={(id) => showInText("suggestion", id)}
                    onChanged={refreshSuggestions}
                  />
                ),
              },
              {
                id: "sources",
                label: "Sources",
                // Loaded when first looked at. "Cite" starts it afresh, with the keyboard in its search.
                body: seenSources > 0 && <CitePanel key={seenSources} editor={editor} projectId={projectId} canEdit={!isProfessor} autoFocus={seenSources > 1} onCited={beside ? undefined : afterCiting} />,
              },
              {
                id: "versions",
                label: "Versions",
                body: (
                  <>
                    <VersionControls sectionId={section.id} path={`${path(section.id)}/versions`} canSave={!isProfessor} session={session} />
                    {/* What the bar below the text has no room for on a phone. */}
                    <div className="workspace-goal-phone mt-6 border-t-2 border-ink pt-3">
                      <Goal editor={editor} section={facts} onChanged={refreshFacts} />
                      <p className="mt-2">Here now: {here.length ? here.join(", ") : "Connecting…"}</p>
                    </div>
                    <dl className="workspace-facts">
                      <dt>Last edited</dt>
                      <dd>{facts.last_edited_at ? `${formatDateTime(facts.last_edited_at)}${editedBy ? `, ${editedBy}` : ""}` : "Not yet"}</dd>
                    </dl>
                  </>
                ),
              },
            ]}
          />
        </aside>
      </div>

      <div role="group" aria-label="About this section" className="workspace-foot" inert={covered}>
        <button type="button" className="workspace-open-outline btn-secondary text-base" aria-expanded={sheet === "outline"} aria-controls="workspace-outline" onClick={(event) => openSheet("outline", event)}>
          Outline
        </button>
        <Lengths editor={editor} section={facts} sections={sections} onChanged={refreshFacts} />
        <p className="workspace-here">
          <span>Here now: </span>
          <span data-testid="viewers">{here.length ? here.join(", ") : "Connecting…"}</span>
        </p>
        <button type="button" className="workspace-shortcuts btn-secondary text-base" onClick={() => setShortcuts(true)}>
          Shortcuts
        </button>
        <button type="button" aria-label="Comments, suggestions, sources and versions" className="workspace-open-panel btn-secondary text-base" aria-expanded={sheet === "panel"} aria-controls="workspace-panel" onClick={(event) => openSheet("panel", event)}>
          Comments
        </button>
      </div>
      <p role="status" className="sr-only">
        {news}
      </p>
      {editor && (
        <SelectionMenu editor={editor} canEdit={!isProfessor} onComment={comment} onImprove={isProfessor ? undefined : improve} onLink={isProfessor ? undefined : () => setLinking(true)} />
      )}
      {editor && !isProfessor && <SlashMenu editor={editor} onCite={cite} />}
      <Shortcuts
        open={shortcuts}
        onClose={() => {
          setShortcuts(false);
          toText();
        }}
        canEdit={!isProfessor}
      />
    </div>
  );
}

// These two follow every few words that are typed, so they are drawn apart from the rest.

function Guide({ editor, title, saved, canEdit }: { editor: Editor | null; title: string; saved: number; canEdit: boolean }) {
  return <SectionGuide title={title} words={useFromText(editor, wordsIn, saved)} canEdit={canEdit} />;
}

function Lengths({ editor, section, sections, onChanged }: { editor: Editor | null; section: OutlineSection; sections: OutlineSection[]; onChanged(): void }) {
  const words = useFromText(editor, wordsIn, section.word_count);
  const paper = sections.reduce((sum, s) => sum + (s.id === section.id ? words : s.word_count), 0);
  return (
    <>
      {section.word_goal === null && <p data-testid="word-count">{wordLabel(words)}</p>}
      <div className="workspace-goal">
        <WordGoal sectionId={section.id} words={words} goal={section.word_goal} onChanged={onChanged} />
      </div>
      <p className="workspace-paper">{wordLabel(paper)} in the whole paper</p>
    </>
  );
}

function Goal({ editor, section, onChanged }: { editor: Editor | null; section: OutlineSection; onChanged(): void }) {
  return <WordGoal sectionId={section.id} words={useFromText(editor, wordsIn, section.word_count)} goal={section.word_goal} onChanged={onChanged} />;
}
