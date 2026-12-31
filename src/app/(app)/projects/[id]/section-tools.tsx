"use client";

import { useEffect, useRef, useState } from "react";
import { removeSection, renameSection } from "./paper/actions";
import { MAX_TITLE } from "@/lib/sections";

type Props = { section: { id: string; title: string }; removable: boolean; onChanged(): Promise<void> };

/** Renames a section in place, or removes one that nobody has written in. */
export function SectionTools({ section, removable, onChanged }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const toggled = useRef(false);

  useEffect(() => {
    if (toggled.current) box.current?.querySelector<HTMLElement>(open ? "input" : "button")?.focus();
  }, [open]);
  function toggle(next: boolean) {
    toggled.current = true;
    setError("");
    setOpen(next);
  }

  async function send(work: () => Promise<{ error?: string }>) {
    if (pending) return;
    setPending(true);
    const result = await work().catch(() => ({ error: "We couldn't reach the server. Try again." }));
    if (!result.error) await onChanged();
    setPending(false);
    if (result.error) setError(result.error);
    else toggle(false);
  }

  return (
    <div ref={box} className="section-tools">
      {!open ? (
        <button type="button" className="btn-secondary text-base" aria-label={`${removable ? "Rename or remove" : "Rename"} ${section.title}`} onClick={() => toggle(true)}>
          {removable ? "Rename or remove" : "Rename"}
        </button>
      ) : (
        <form
          noValidate
          className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-2"
          onSubmit={(event) => {
            event.preventDefault();
            const title = String(new FormData(event.currentTarget).get("title") ?? "");
            void send(() => renameSection(section.id, title));
          }}
          onKeyDown={(event) => event.key === "Escape" && !pending && toggle(false)}
        >
          <input name="title" aria-label={`New name for ${section.title}`} defaultValue={section.title} maxLength={MAX_TITLE} autoComplete="off" className="input max-w-sm" aria-invalid={error ? true : undefined} />
          <button type="submit" className="btn-secondary" aria-disabled={pending || undefined}>
            {pending ? "Saving…" : "Save name"}
          </button>
          {removable && (
            <button type="button" className="btn-secondary" aria-disabled={pending || undefined} onClick={() => void send(() => removeSection(section.id))}>
              Remove section
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={() => !pending && toggle(false)}>
            Cancel
          </button>
          <p role="alert" className="field-error w-full">
            {error}
          </p>
        </form>
      )}
    </div>
  );
}
