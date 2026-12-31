"use client";

import { useEffect, useRef, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";
import type { SourceKind } from "@/lib/database.types";
import type { SourceErrors } from "@/lib/sources";
import { editSource, withdrawSource, type AddSourceState } from "./actions";

type Source = { id: string; kind: SourceKind; title: string; authors: string; year: number | null; link: string | null; withdrawn_at: string | null };

/** Corrects a source's details, or takes it out of the reference list. Both stay in the record. */
export function CorrectSource({ projectId, source }: { projectId: string; source: Source }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const toggled = useRef(false);
  useEffect(() => {
    if (toggled.current) box.current?.querySelector<HTMLElement>(open ? "input:not([type=hidden])" : "button")?.focus();
  }, [open]);
  const toggle = (next: boolean) => {
    toggled.current = true;
    setOpen(next);
  };

  async function withdraw(withdrawn: boolean) {
    if (busy) return;
    setBusy(true);
    const result = await withdrawSource(projectId, source.id, withdrawn).catch(() => ({ error: "We couldn't reach the server. Try again." }));
    setProblem(result.error ?? "");
    setBusy(false);
  }

  return (
    <div ref={box} className="mt-1">
      {!open ? (
        <div className="flex flex-wrap gap-x-6">
          {!source.withdrawn_at && (
            <button type="button" className="btn-secondary" aria-label={`Correct ${source.title}`} onClick={() => toggle(true)}>
              Correct details
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            aria-disabled={busy || undefined}
            aria-label={`${source.withdrawn_at ? "Put back" : "Withdraw"} ${source.title}`}
            onClick={() => void withdraw(!source.withdrawn_at)}
          >
            {source.withdrawn_at ? "Put back" : "Withdraw"}
          </button>
        </div>
      ) : (
        <Details projectId={projectId} source={source} onDone={() => toggle(false)} />
      )}
      <FormStatus error={problem} />
    </div>
  );
}

function Details({ projectId, source, onDone }: { projectId: string; source: Source; onDone(): void }) {
  const { state, pending, formProps, buttonProps } = useKeptForm<AddSourceState>((_, form) => editSource(projectId, source.id, form), {});
  const errors: SourceErrors = state.errors ?? {};
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (state.added) done.current();
  }, [state]);

  const field = (name: "title" | "authors" | "year" | "link", label: string, value: string, extra = {}) => (
    <div>
      <label htmlFor={`${name}-${source.id}`} className="label">
        {label}
      </label>
      <input
        id={`${name}-${source.id}`}
        name={name}
        defaultValue={value}
        autoComplete="off"
        className="input mt-1"
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] && `${name}-error-${source.id}`}
        {...extra}
      />
      {errors[name] && (
        <p id={`${name}-error-${source.id}`} className="field-error">
          {errors[name]}
        </p>
      )}
    </div>
  );
  return (
    <form {...formProps} aria-label={`Correct ${source.title}`} className="mt-3 max-w-xl space-y-4 border-l-[3px] border-ink pl-5">
      <input type="hidden" name="kind" value={source.kind} />
      {field("title", "Title", source.title, { maxLength: 500 })}
      {field("authors", "Authors", source.authors, { maxLength: 1000 })}
      {field("year", "Year", String(source.year ?? ""), { inputMode: "numeric", maxLength: 4 })}
      {source.kind !== "pdf" && field("link", source.kind === "doi" ? "DOI" : "Web address", source.link ?? "", { spellCheck: false })}
      <p className="text-base">A corrected source needs a new review.</p>
      <FormStatus error={state.error} />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <button {...buttonProps}>{pending ? "Saving…" : "Save changes"}</button>
        <button type="button" className="btn-secondary" onClick={() => !pending && onDone()}>
          Cancel
        </button>
      </div>
    </form>
  );
}
