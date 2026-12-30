"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent } from "@tiptap/react";
import { saveSteps } from "@/app/(app)/projects/[id]/paper/actions";
import type { Json, SectionStatus } from "@/lib/database.types";
import { formatDateTime } from "@/lib/format";
import { viewerNames, wordLabel, type Member } from "@/lib/sections";
import { createClient } from "@/lib/supabase/client";
import { parseStepsMessage } from "@/lib/sync/session";
import { stepFetcher } from "@/lib/sync/steps";
import { countWords } from "@/lib/words";
import { LostWords } from "./lost-words";
import { SaveStatus } from "./save-status";
import { StatusControls } from "./status-controls";
import { Toolbar } from "./toolbar";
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
      ? { class: "manuscript", role: "region", "aria-label": `${section.title}, read only` }
      : { class: "manuscript", role: "textbox", "aria-multiline": "true", "aria-label": `${section.title}, text`, "aria-describedby": "editing-note" },
    onLost: (text) => text.trim() && setLost((texts) => [...texts, text]),
    onTooLong: () => setTooLong(true),
  });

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
      },
      onJoined() {
        session?.catchUp();
        void refreshFacts();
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

      <div className="workspace-text">
        {phase === "unreadable" ? (
          <p role="alert" className="font-bold text-red-800">
            The stored text of this section is damaged and can&apos;t be shown. Nothing has been changed. Every edit is still in the project&apos;s record.
          </p>
        ) : (
          <>
            <div className="workspace-bar">
              {isProfessor ? (
                <p className="py-2 text-base">
                  {status?.broken ? "Live updates have stopped." : connected && !status?.failing ? "Read only. Changes appear as the student types." : "Read only. Reconnecting…"}
                </p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-x-6">
                  {editor && <Toolbar editor={editor} label={`Format ${section.title}`} />}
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
            {!isProfessor && (
              <p id="editing-note" className={facts.status === "approved" ? "mb-6 border-y-2 border-ink py-3" : "sr-only"}>
                {facts.status === "approved"
                  ? "This section is approved. If you change the text, it goes back to drafting and needs approval again."
                  : "Your text saves by itself."}
              </p>
            )}

            {editor ? <EditorContent editor={editor} /> : <p>{phase === "restoring" ? "Bringing back your unsaved edits…" : "Opening the text…"}</p>}
            {isProfessor && editor && words === 0 && <p>Nothing written yet.</p>}
          </>
        )}
      </div>
    </div>
  );
}
