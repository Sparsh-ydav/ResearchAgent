"use client";

import { useState } from "react";

/** On a phone the form waits behind a button, so that the list is not pushed down by it. Wide screens show both. */
export function AddPanel({ startOpen, children }: { startOpen: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section aria-labelledby="add-heading" className="part sources-add">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 id="add-heading" className="part-title">
          Add a source
        </h2>
        <button type="button" className="btn-secondary lg:hidden" aria-expanded={open} aria-controls="add-panel" onClick={() => setOpen(!open)}>
          {open ? "Close the form" : "Open the form"}
        </button>
      </div>
      <div id="add-panel" className={open ? undefined : "max-lg:hidden"}>
        {children}
      </div>
    </section>
  );
}
