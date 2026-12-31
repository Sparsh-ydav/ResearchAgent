"use client";

/** Shown if the editor itself fails. Unsent edits are in the browser's storage and come back on reload. */
export default function SectionError() {
  return (
    <div className="grow bg-stock px-(--edge) py-14">
      <h1 className="part-title">This section couldn&apos;t be shown</h1>
      <p role="alert" className="mb-5 max-w-[60ch]">
        Something went wrong on this page. Your saved text is safe, and unsaved edits are kept in this browser.
      </p>
      <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
        Reload the page
      </button>
    </div>
  );
}
