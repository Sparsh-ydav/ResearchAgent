"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FormStatus } from "@/components/form-status";
import type { SourceKind } from "@/lib/database.types";
import { parseSourceInput, pdfProblem, type SourceErrors } from "@/lib/sources";
import { useEarlySubmit } from "@/components/use-early-submit";
import { clientLater } from "@/lib/supabase/later";
import { addSource, type AddSourceState } from "./actions";

const KINDS: { kind: SourceKind; label: string }[] = [
  { kind: "pdf", label: "PDF file" },
  { kind: "doi", label: "DOI" },
  { kind: "url", label: "Web address" },
];

const OFFLINE = "We couldn't reach the server. Check your connection and try again.";

/** Guests can't store files, so they add sources by DOI or address. */
export function AddSourceForm({ projectId, canUpload }: { projectId: string; canUpload: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  const waits = useEarlySubmit(form);
  // A file that is stored but not yet listed, so trying again doesn't upload it twice.
  const stored = useRef<{ file: File; path: string } | null>(null);
  const [kind, setKind] = useState<SourceKind>(canUpload ? "pdf" : "doi");
  const [pending, setPending] = useState<"uploading" | "adding" | null>(null);
  const [round, setRound] = useState(0); // a new key empties the fields
  const [state, setState] = useState<AddSourceState>({});
  const errors: SourceErrors = state.errors ?? {};

  /** Stores the PDF. */
  async function upload(file: File): Promise<{ path: string } | { error: string }> {
    if (stored.current?.file === file) return stored.current;
    const path = `${projectId}/${crypto.randomUUID()}.pdf`;
    const { error } = await (await clientLater()).storage.from("sources")
      .upload(path, file, { contentType: "application/pdf" });
    if (error) {
      if (/size/i.test(error.message)) return { error: "That file is larger than 20 MB." };
      if (/row-level security|jwt|unauthorized/i.test(error.message)) return { error: "The file wasn't accepted. You may have reached the limit of 100 files or 250 MB, or been signed out." };
      return { error: "We couldn't upload the file. Check your connection and try again." };
    }
    stored.current = { file, path };
    return { path };
  }

  async function submit(data: FormData): Promise<AddSourceState> {
    const chosen = data.get("file");
    data.delete("file"); // goes straight to Storage, not through the server
    const file = chosen instanceof File && chosen.name ? chosen : null;

    const parsed = parseSourceInput(data);
    const fileError = kind === "pdf" ? await pdfProblem(file) : null;
    if (!parsed.ok || fileError) return { errors: { ...(parsed.ok ? {} : parsed.errors), ...(fileError && { file: fileError }) } };

    if (kind === "pdf") {
      setPending("uploading");
      const result = await upload(file!).catch(() => ({ error: OFFLINE }));
      if ("error" in result) return { errors: { file: result.error } };
      data.set("file_path", result.path);
    }
    setPending("adding");
    return addSource(projectId, data).catch(() => ({ error: OFFLINE }));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending("adding");
    setState({});
    const result = await submit(data);
    // Draw the errors first, so that there is a marked field to move to.
    flushSync(() => {
      setState(result);
      setPending(null);
    });
    if (result.added) {
      flushSync(() => setRound((n) => n + 1));
      form.current?.querySelector<HTMLElement>("button[type=submit]")?.focus(); // the fields were replaced
      stored.current = null;
    } else if (result.errors) {
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    }
  }

  const field = (name: keyof SourceErrors, hint?: boolean) => ({
    id: `source-${name}`,
    name,
    readOnly: !!pending,
    className: "input mt-1",
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": [hint && `source-${name}-hint`, errors[name] && `source-${name}-error`].filter(Boolean).join(" ") || undefined,
  });
  const problem = (name: keyof SourceErrors) =>
    errors[name] && (
      <p id={`source-${name}-error`} className="field-error">
        {errors[name]}
      </p>
    );

  return (
    <form ref={form} {...waits} onSubmit={onSubmit} className="space-y-7" noValidate aria-labelledby="add-heading" aria-busy={!!pending}>
      <fieldset disabled={!!pending}>
        <legend className="label">What are you adding?</legend>
        <div className="mt-1 flex flex-wrap gap-x-7">
          {KINDS.filter((k) => canUpload || k.kind !== "pdf").map((k) => (
            <label key={k.kind} className="flex min-h-11 cursor-pointer items-center gap-2.5">
              <input
                type="radio"
                name="kind-choice"
                checked={kind === k.kind}
                onChange={() => {
                  setKind(k.kind);
                  setState({});
                }}
                className="size-5 accent-ink"
              />
              {k.label}
            </label>
          ))}
        </div>
        {!canUpload && <p className="text-base">Sign in with your email to add PDF files.</p>}
      </fieldset>
      <input type="hidden" name="kind" value={kind} />

      <div key={round} className="space-y-7">
        {kind === "pdf" && (
          <div>
            <label htmlFor="source-file" className="label">
              PDF file
            </label>
            <input
              {...field("file", true)}
              type="file"
              accept="application/pdf,.pdf"
              required
              className="input mt-1 cursor-pointer file:mr-4 file:cursor-pointer file:border-0 file:bg-transparent file:p-0 file:font-bold file:underline file:underline-offset-4"
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0];
                const fileError = file ? await pdfProblem(file) : null;
                setState((s) => ({ errors: { ...s.errors, file: fileError ?? undefined } }));
              }}
            />
            <p id="source-file-hint" className="mt-1 text-base">
              Up to 20 MB. Only people on this project can open it.
            </p>
            {problem("file")}
          </div>
        )}

        {kind !== "pdf" && (
          <div key={kind}>
            <label htmlFor="source-link" className="label">
              {kind === "doi" ? "DOI" : "Web address"}
            </label>
            <input {...field("link", kind === "doi")} type={kind === "url" ? "url" : "text"} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
            {kind === "doi" && (
              <p id="source-link-hint" className="mt-1 text-base">
                For example 10.1000/xyz123, or the doi.org link.
              </p>
            )}
            {problem("link")}
          </div>
        )}

        <div>
          <label htmlFor="source-title" className="label">
            Title
          </label>
          <input {...field("title")} required maxLength={500} autoComplete="off" />
          {problem("title")}
        </div>

        <div className="grid gap-5 sm:grid-cols-[1fr_8rem]">
          <div>
            <label htmlFor="source-authors" className="label">
              Authors <span className="font-normal">(optional)</span>
            </label>
            <input {...field("authors")} maxLength={1000} autoComplete="off" />
            {problem("authors")}
          </div>
          <div>
            <label htmlFor="source-year" className="label">
              Year <span className="font-normal">(optional)</span>
            </label>
            <input {...field("year")} inputMode="numeric" maxLength={4} autoComplete="off" />
            {problem("year")}
          </div>
        </div>

      </div>

      <FormStatus error={state.error} success={state.added && `Added “${state.added}”.`} />
      {/* Not `disabled` while pending: that would drop keyboard focus. */}
      <button type="submit" className="btn-primary aria-disabled:cursor-wait aria-disabled:opacity-60" aria-disabled={!!pending}>
        {pending === "uploading" ? "Uploading…" : pending ? "Adding…" : "Add source"}
      </button>
    </form>
  );
}
