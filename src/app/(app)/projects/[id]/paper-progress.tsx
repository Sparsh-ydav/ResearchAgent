"use client";

import Link from "@/components/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addSection, moveSection } from "./paper/actions";
import { SectionTools } from "./section-tools";
import { SectionDots } from "../section-dots";
import { StatusMark } from "@/components/editor/status-mark";
import { useProjectChannel } from "@/components/editor/use-project-channel";
import { FormStatus } from "@/components/form-status";
import { UnreadBadge } from "@/components/unread";
import { useKeptForm } from "@/components/use-kept-form";
import { countUnread } from "@/lib/comments";
import type { SectionStatus } from "@/lib/database.types";
import { formatDateTime } from "@/lib/format";
import { MAX_TITLE, goalLabel, moveItem, progressSummary, suggestionsWaiting, viewerNames, waitingLabel, type Member } from "@/lib/sections";
import { clientLater } from "@/lib/supabase/later";

export type SectionRow = {
  id: string;
  title: string;
  status: SectionStatus;
  word_count: number;
  word_goal: number | null;
  last_edited_at: string | null;
  last_edited_by: string | null;
};

type Props = { projectId: string; initial: SectionRow[]; initialUnread: Record<string, number>; initialWaiting: Record<string, number>; members: Member[]; userId: string };

const ask = <Name extends "unread_comments" | "waiting_for_me">(name: Name) =>
  clientLater().then((supabase) => supabase.rpc(name), () => ({ data: null }));

/** Every section of the paper with its progress, kept up to date, in an order anyone can change. */
export function PaperProgress({ projectId, initial, initialUnread, initialWaiting, members, userId }: Props) {
  const router = useRouter();
  const [sections, setSections] = useState(initial);
  const [unread, setUnread] = useState(initialUnread);
  const [news, setNews] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);

  // Moves show at once and are sent one by one; until the last is answered, the server's order is out of date.
  const moving = useRef(0);
  const queue = useRef(Promise.resolve());
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++request.current;
    const supabase = await clientLater().catch(() => null);
    if (!supabase) return;
    const { data } = await supabase
      .from("sections")
      .select("id, title, status, word_count, word_goal, last_edited_at, last_edited_by")
      .eq("project_id", projectId)
      .order("position");
    if (data && mine === request.current && !moving.current) setSections(data);
  }, [projectId]);

  const unreadRequest = useRef(0);
  const refreshUnread = useCallback(async () => {
    const mine = ++unreadRequest.current;
    const { data } = await ask("unread_comments");
    if (data && mine === unreadRequest.current) setUnread(countUnread(data, "section_id"));
  }, []);

  const [waiting, setWaiting] = useState(initialWaiting);
  const refreshWaiting = useCallback(async () => {
    const { data } = await ask("waiting_for_me");
    if (data) setWaiting(suggestionsWaiting(data));
  }, []);

  const { viewers } = useProjectChannel(projectId, {
    onEvent: (event) => {
      if (event === "comments") void refreshUnread();
      else if (event === "suggestions") void refreshWaiting();
      else if (event === "members" || event === "sources" || event === "project") router.refresh(); // drawn by the server, outside this list
      else if (event === "steps" || event === "sections") void refresh();
    },
    onJoined: () => {
      void refresh();
      void refreshUnread();
      void refreshWaiting();
    },
  });

  const list = useRef<HTMLOListElement>(null);
  const pressed = useRef<string | null>(null);
  useLayoutEffect(() => {
    // Moving a row in the page takes the focus off its button.
    if (pressed.current) list.current?.querySelector<HTMLElement>(`[data-move="${pressed.current}"]`)?.focus();
    pressed.current = null;
  }, [sections]);

  function move(section: SectionRow, delta: -1 | 1) {
    const moved = moveItem(sections, section.id, delta);
    if (!moved) return;
    pressed.current = `${section.id} ${delta}`;
    setSections(moved.items);
    setNews(`${section.title} is now ${moved.position} of ${sections.length}.`);
    setError("");
    moving.current++;
    queue.current = queue.current.then(async () => {
      const failed = await moveSection(section.id, moved.position).then(
        (result) => result.error,
        () => "We couldn't reach the server, so the section was not moved.",
      );
      moving.current--;
      if (failed) {
        setError(failed);
        setNews("");
      }
      if (!moving.current) await refresh();
    });
  }

  return (
    <>
      <div className="outline-head">
        <SectionDots sections={sections} />
        <p data-testid="paper-summary">{progressSummary(sections)}</p>
        {sections.length > 0 && (
          <button type="button" className="btn-secondary" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? "Done" : "Rename or reorder"}
          </button>
        )}
      </div>
      <ol ref={list} aria-label="Sections" className="section-list" data-editing={editing || undefined}>
        {sections.map((section, i) => {
          const here = viewerNames(viewers, section.id, members, userId);
          const editor = section.last_edited_by && (members.find((m) => m.user_id === section.last_edited_by)?.name ?? "a former member");
          return (
            <li key={section.id} className="section-row">
              <span className="section-number" aria-hidden="true">
                {i + 1}
              </span>
              <h3 className="section-name">
                <Link href={`/projects/${projectId}/paper/${section.id}`} className="hover:text-blue">
                  {section.title}
                </Link>
              </h3>
              <div className="section-facts">
                <span className="section-status">
                  <span className="sr-only">Status: </span>
                  <StatusMark status={section.status} />
                </span>
                <span className="section-words">
                  {goalLabel(section.word_count, section.word_goal)}
                  {section.word_goal && <span aria-hidden="true" className="section-goal" style={{ "--done": Math.min(1, section.word_count / section.word_goal) } as React.CSSProperties} />}
                </span>
                <span className="section-edited">
                  {section.last_edited_at ? `Edited ${formatDateTime(section.last_edited_at)}${editor ? ` by ${editor}` : ""}` : "No edits yet"}
                </span>
                {(here.length > 0 || unread[section.id] > 0 || waiting[section.id] > 0) && (
                  <span className="section-viewers">
                    <UnreadBadge count={unread[section.id] ?? 0} />{" "}
                    {waiting[section.id] > 0 && <span className="badge">{waitingLabel(waiting[section.id], "suggestion")}</span>} {here.length > 0 && `Viewing now: ${here.join(", ")}`}
                  </span>
                )}
              </div>
              <div className="section-moves">
                <MoveButton section={section} delta={-1} off={i === 0} onMove={move} />
                <MoveButton section={section} delta={1} off={i === sections.length - 1} onMove={move} />
              </div>
              <SectionTools section={section} removable={!section.last_edited_at && section.status === "not_started"} onChanged={refresh} />
            </li>
          );
        })}
      </ol>
      <p role="status" className="sr-only">
        {news}
      </p>
      <p role="alert" className="field-error">
        {error}
      </p>
      <AddSection projectId={projectId} onAdded={refresh} />
    </>
  );
}

function MoveButton({ section, delta, off, onMove }: { section: SectionRow; delta: -1 | 1; off: boolean; onMove(section: SectionRow, delta: -1 | 1): void }) {
  // aria-disabled, not disabled: the button keeps the focus when its section reaches the end.
  return (
    <button
      type="button"
      className="tool"
      data-move={`${section.id} ${delta}`}
      aria-label={`Move ${section.title} ${delta < 0 ? "up" : "down"}`}
      aria-disabled={off || undefined}
      onClick={() => !off && onMove(section, delta)}
    >
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true" focusable="false">
        <path d={delta < 0 ? "M12 20V5M5.5 11.5 12 5l6.5 6.5" : "M12 4v15M5.5 12.5 12 19l6.5-6.5"} />
      </svg>
    </button>
  );
}

function AddSection({ projectId, onAdded }: { projectId: string; onAdded(): void }) {
  const { state, pending, form, formProps, buttonProps } = useKeptForm<{ error?: string; added?: string }>(addSection.bind(null, projectId), {});
  useEffect(() => {
    if (!state.added) return;
    form.current?.reset();
    onAdded();
  }, [state, onAdded, form]);

  return (
    <form {...formProps} className="mt-8 max-w-xl">
      <label htmlFor="section-title" className="label">
        Add a section
      </label>
      <div className="mt-1 flex flex-col gap-3 sm:flex-row">
        <input
          id="section-title"
          name="title"
          required
          maxLength={MAX_TITLE}
          autoComplete="off"
          className="input sm:flex-1"
          aria-invalid={state.error ? true : undefined}
          aria-describedby="section-title-status"
        />
        <button {...buttonProps}>{pending ? "Adding…" : "Add section"}</button>
      </div>
      <div id="section-title-status" className="mt-1">
        <FormStatus error={state.error} success={state.added ? `${state.added} was added at the end.` : undefined} />
      </div>
    </form>
  );
}
