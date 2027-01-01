"use client";

import { useState } from "react";
import { FormStatus } from "@/components/form-status";

const FORMATS = [
  { format: "pdf", name: "PDF", look: "btn-primary" },
  { format: "docx", name: "Word", look: "btn-outline" },
] as const;

type Format = (typeof FORMATS)[number];

const OFFLINE = "We couldn't reach the server. Check your connection and try again.";

/** Takes the file's name from the answer's Content-Disposition. */
function nameIn(response: Response): string | null {
  const name = /filename\*=UTF-8''([^;]+)/.exec(response.headers.get("content-disposition") ?? "")?.[1];
  return name ? decodeURIComponent(name) : null;
}

async function save(address: string, fallback: string) {
  // Someone whose session has ended is sent to another page, which would otherwise be saved as the paper.
  const response = await fetch(address, { redirect: "manual", cache: "no-store" });
  if (response.type === "opaqueredirect") throw new Error("Your session has expired. Sign in again.");
  if (!response.ok) {
    const plain = response.headers.get("content-type")?.startsWith("text/plain");
    throw new Error(plain ? await response.text() : "The file couldn't be made. Please try again.");
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = nameIn(response) ?? fallback;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** They are links, so they also work before the page's script has loaded. */
export function Downloads({ projectId }: { projectId: string }) {
  const [busy, setBusy] = useState<Format | null>(null);
  const [saved, setSaved] = useState<Format | null>(null);
  const [error, setError] = useState<string>();

  async function download(chosen: Format, address: string) {
    if (busy) return;
    setBusy(chosen);
    setSaved(null);
    setError(undefined);
    try {
      await save(address, `paper.${chosen.format}`);
      setSaved(chosen);
    } catch (reason) {
      // fetch() fails with a TypeError when it gets no answer.
      setError(reason instanceof Error && !(reason instanceof TypeError) ? reason.message : OFFLINE);
    }
    setBusy(null);
  }

  return (
    <div className="reading-downloads">
      <div className="flex flex-wrap gap-3">
        {FORMATS.map((f) => {
          const address = `/projects/${projectId}/download?format=${f.format}`;
          return (
            <a
              key={f.format}
              href={address}
              aria-disabled={busy !== null}
              className={`${f.look} aria-disabled:cursor-wait aria-disabled:opacity-60`}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                void download(f, address);
              }}
            >
              {busy === f ? `Making the ${f.name} file…` : `Download ${f.name}`}
            </a>
          );
        })}
        <button type="button" className="btn-outline" onClick={() => window.print()}>
          Print
        </button>
      </div>
      <div className="mt-2">
        <FormStatus error={error} success={saved ? `The ${saved.name} file is in your downloads.` : undefined} />
      </div>
    </div>
  );
}
