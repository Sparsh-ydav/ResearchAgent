"use client";

export function PageError({ error }: { error: Error & { digest?: string } }) {
  return (
    <div className="sheet grow">
      <h1 className="giant sheet-title">Something broke</h1>
      <div className="sheet-work">
        <p role="alert" className="mb-6 max-w-[48ch]">
          We couldn&apos;t load this page. Your work is saved and nothing has been deleted. Please try again in a moment.
        </p>
        <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
          Try again
        </button>
        {error.digest && <p className="mt-6 text-base">If it keeps happening, mention code {error.digest}.</p>}
      </div>
    </div>
  );
}
