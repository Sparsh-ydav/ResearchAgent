/** Announces form-level success/error messages to screen readers. */
export function FormStatus({ error, success }: { error?: string; success?: string }) {
  return (
    <div aria-live="polite" role="status" className="min-h-0">
      {error && <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{error}</p>}
      {success && (
        <p className="rounded-md border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">{success}</p>
      )}
    </div>
  );
}
