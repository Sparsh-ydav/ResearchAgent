"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "@/components/link";
import type { Editor } from "@tiptap/core";
import { Selection } from "@tiptap/pm/state";
import { useEditorState } from "@tiptap/react";
import { formatReferences, isNumbered, type Segment } from "@/lib/citations";
import { everyRow } from "@/lib/comments";
import type { CitationStyleEnum, Database } from "@/lib/database.types";
import { citationNumbers, citeInText, hasNarrative, segmentText } from "@/lib/in-text";
import { SOURCE_STATUS_LABELS } from "@/lib/sources";
import { createClient } from "@/lib/supabase/client";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { useLoaded } from "./use-loaded";

type Source = Database["public"]["Tables"]["sources"]["Row"];
type Props = {
  editor: Editor | null;
  projectId: string;
  canEdit: boolean;
  autoFocus?: boolean;
  /** A citation is in the text. Whoever closes the panel then has to pass this on to screen readers. */
  onCited?(news: string): void;
};

/** Where a citation goes: at the cursor, after any selected words. Null if no text can go there. */
function insertAt(editor: Editor): number | null {
  const { $to } = editor.state.selection;
  return $to.parent.inlineContent ? $to.pos : (Selection.findFrom($to, -1, true)?.to ?? null);
}

/** Puts a citation into the text like typing would, with a space where words would otherwise touch. */
function insert(editor: Editor, segments: Segment[]): boolean {
  const at = insertAt(editor);
  if (at === null || !editor.isEditable) return false;
  const { state } = editor;
  const $at = state.doc.resolve(at);
  const before = $at.parent.textBetween(0, $at.parentOffset, undefined, " ").at(-1);
  const after = $at.parent.textBetween($at.parentOffset, $at.parent.content.size, undefined, " ").at(0);
  const parts: Segment[] = [
    ...(before && !/[\s([{“‘"'—/]/.test(before) ? [{ text: " " }] : []),
    ...segments,
    ...(after && /[\p{L}\p{N}([“‘]/u.test(after) ? [{ text: " " }] : []),
  ];

  const italic = state.schema.marks.italic.create();
  const marks = $at.marks();
  const nodes = parts.map(({ text, italic: slanted }) => state.schema.text(text, slanted ? italic.addToSet(marks) : marks));
  const length = nodes.reduce((sum, node) => sum + node.nodeSize, 0);
  editor
    .chain()
    .insertContentAt(at, nodes.map((node) => node.toJSON()), { updateSelection: false })
    .setTextSelection(at + length)
    .focus()
    .run();
  return !editor.state.doc.eq(state.doc);
}

/** The words before the place a citation would go, to show where that is. */
function lastWords(editor: Editor): string {
  const at = insertAt(editor);
  if (at === null) return "";
  const $at = editor.state.doc.resolve(at);
  const line = $at.parent.textBetween(0, $at.parentOffset, undefined, " ");
  const words = line.trim().split(/\s+/);
  return words.length > 5 ? `…${words.slice(-5).join(" ")}` : words.join(" ");
}

const Cited = ({ segments }: { segments: Segment[] }) => segments.map(({ text, italic }, i) => (italic ? <em key={i}>{text}</em> : <span key={i}>{text}</span>));

/** The project's sources, to cite in the text. Someone who can't write reads how each one is cited. */
export function CitePanel({ editor, projectId, canEdit, autoFocus, onCited }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const load = useCallback(async () => {
    const [{ data: project }, sources] = await Promise.all([
      supabase.from("projects").select("citation_style").eq("id", projectId).maybeSingle(),
      everyRow<Source>((from, to) => supabase.from("sources").select("*").eq("project_id", projectId).order("created_at").order("id").range(from, to)),
    ]);
    return project && sources && { style: project.citation_style, sources: sources.filter((s) => !s.withdrawn_at) };
  }, [supabase, projectId]);
  const { data, failed, refresh } = useLoaded(load);

  const search = useRef<HTMLInputElement>(null);
  const hasSources = Boolean(data?.sources.length);
  useEffect(() => {
    if (autoFocus && hasSources) search.current?.focus();
  }, [autoFocus, hasSources]);

  return (
    <section
      aria-label="Cite a source"
      className="cite"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !editor || editor.isDestroyed) return;
        event.preventDefault();
        editor.commands.focus();
      }}
    >
      {failed && (
        <p role="alert" className="font-bold text-red-800">
          We couldn&apos;t load the sources. Refresh the list to try again.
        </p>
      )}
      {!data && !failed && <p>Loading sources…</p>}
      {data && !hasSources && (
        <p>
          {canEdit ? "This project has no sources yet. Add one, and you can cite it from here." : "This project has no sources yet."}{" "}
          <Link href={`/projects/${projectId}/sources`} className="font-bold underline decoration-2 underline-offset-4 hover:text-blue">
            {canEdit ? "Add a source" : "Go to sources"}
          </Link>
        </p>
      )}
      {data && hasSources && <Sources {...data} editor={editor} canEdit={canEdit} search={search} onCited={onCited} />}
      <div className="cite-foot">
        <button type="button" className="btn-secondary" onClick={() => void refresh()}>
          Refresh the list
        </button>
        {hasSources && (
          <Link href={`/projects/${projectId}/sources`} className="btn-secondary">
            All sources
          </Link>
        )}
      </div>
    </section>
  );
}

type SourcesProps = { style: CitationStyleEnum; sources: Source[]; editor: Editor | null; canEdit: boolean; search: React.RefObject<HTMLInputElement | null>; onCited: Props["onCited"] };

function Sources({ style, sources, editor, canEdit, search, onCited }: SourcesProps) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [narrative, setNarrative] = useState(false);
  const [pages, setPages] = useState("");
  const [result, setResult] = useState<{ text: string; after?: string; failed?: boolean } | null>(null);
  const place = useEditorState({ editor, selector: ({ editor: e }) => (e && !e.isDestroyed ? { after: lastWords(e), editable: e.isEditable } : null) });

  const numbers = useMemo(() => citationNumbers(sources), [sources]);
  // Approved ones first, and within each group the order of the reference list.
  const entries = useMemo(() => {
    const rank = (s: Source) => (s.status === "approved" ? 0 : 1);
    return formatReferences(sources, style)
      .map((r) => r.source)
      .sort((a, b) => rank(a) - rank(b))
      .map((source) => ({ source, cited: citeInText(source, style, { pages, number: numbers.get(source.id) }) }));
  }, [sources, style, pages, numbers]);

  const twins = useMemo(() => {
    const count = new Map<string, number>();
    for (const { cited } of entries) count.set(segmentText(cited.parenthetical), (count.get(segmentText(cited.parenthetical)) ?? 0) + 1);
    return count;
  }, [entries]);

  const wanted = query.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").split(/\s+/).filter(Boolean);
  const shown = entries.filter(({ source }) => {
    const text = `${source.authors} ${source.title} ${source.year ?? ""}`.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
    return wanted.every((w) => text.includes(w));
  });

  function cite(segments: Segment[]) {
    if (!editor || editor.isDestroyed) return;
    if (!insert(editor, segments)) return setResult({ text: "The citation couldn't be added. Click in the text first, then try again.", failed: true });
    const news = `${segmentText(segments)} added to the text.`;
    setResult({ text: news, after: lastWords(editor) });
    setPages("");
    onCited?.(news);
  }

  const both = hasNarrative(style);
  const numbered = isNumbered(style);
  const writable = canEdit && place?.editable === true;

  return (
    <>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          list.current?.querySelector<HTMLElement>("button")?.focus();
        }}
      >
        <label htmlFor={`${id}-search`} className="label">
          Find a source
        </label>
        <input ref={search} id={`${id}-search`} type="search" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} aria-describedby={`${id}-found`} className="input mt-1" />
        <p id={`${id}-found`} role="status" className="cite-found">
          {wanted.length ? `${shown.length} of ${entries.length} match` : `${entries.length} ${entries.length === 1 ? "source" : "sources"}, cited in ${CITATION_STYLE_LABELS[style]}`}
        </p>
      </form>

      {canEdit && (
        <div className="cite-options">
          {both && (
            <fieldset>
              <legend className="label">Form</legend>
              {[
                { value: false, label: "(Author, year)" },
                { value: true, label: "Author (year)" },
              ].map(({ value, label }) => (
                <label key={label} className="cite-form">
                  <input type="radio" name={`${id}-form`} checked={narrative === value} onChange={() => setNarrative(value)} />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          <div>
            <label htmlFor={`${id}-pages`} className="label">
              Pages <span className="font-normal">(optional)</span>
            </label>
            <input id={`${id}-pages`} autoComplete="off" maxLength={40} value={pages} onChange={(event) => setPages(event.target.value)} aria-describedby={`${id}-pages-hint`} className="input mt-1" />
            <p id={`${id}-pages-hint`} className="cite-hint">
              Such as 12 or 12-14
            </p>
          </div>
        </div>
      )}

      {canEdit && place && !(result && result.after === place.after) && (
        <p className="cite-place">
          {place.after ? (
            <>
              Goes after <q>{place.after}</q>
            </>
          ) : (
            "Goes at the start of the paragraph."
          )}
        </p>
      )}
      <div role="status" className={`cite-result ${result?.failed ? "text-red-800" : ""}`}>
        {result?.text}
      </div>

      {shown.length === 0 ? (
        <p className="py-3">No source matches “{query.trim()}”.</p>
      ) : (
        <ul ref={list} aria-label="Sources to cite" className="cite-list">
          {shown.map(({ source, cited }) => {
            const segments = (narrative && cited.narrative) || cited.parenthetical;
            const approved = source.status === "approved";
            return (
              <li key={source.id} data-status={source.status}>
                <p className="cite-title">{source.title}</p>
                <p className="cite-by">{[source.authors || "No author", source.year ?? "no date"].join(", ")}</p>
                {!approved && (
                  <p className="cite-status">
                    <span aria-hidden="true" />
                    Not approved: {SOURCE_STATUS_LABELS[source.status].toLowerCase()}
                  </p>
                )}
                <div className="cite-line">
                  <p className="cite-text">
                    <span className="sr-only">In the text: </span>
                    <Cited segments={segments} />
                  </p>
                  {canEdit && (
                    <button type="button" aria-label={`Cite ${source.title}`} aria-disabled={!writable || undefined} className="cite-button" onClick={() => writable && cite(segments)}>
                      Cite
                    </button>
                  )}
                </div>
                {!numbered && twins.get(segmentText(cited.parenthetical))! > 1 && <p className="cite-hint">Another source is cited in the same way. {style === "mla" ? "Add a short title to tell them apart." : "Add a letter after the year to tell them apart, such as 2021a."}</p>}
              </li>
            );
          })}
        </ul>
      )}

      {numbered && (
        <p className="cite-note">
          Numbers follow the reference list, which holds approved sources in the order they were added. Sources that aren&apos;t approved get the next numbers for now. A number can shift when a source is approved or withdrawn, and the text doesn&apos;t change by itself, so check the numbers before you finish.
        </p>
      )}
      {!numbered && canEdit && entries.some(({ cited }) => cited.asTyped) && (
        <p className="cite-note">Names are shortened to family names only when a source lists them like this: Okafor, N.; Smith, J. All others appear as they were typed.</p>
      )}
    </>
  );
}
