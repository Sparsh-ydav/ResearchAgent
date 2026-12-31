/** Announces form-level success/error messages to screen readers. */
export function FormStatus({ error, success }: { error?: string; success?: string }) {
  return (
    <div aria-live="polite" role="status" className="min-h-0 [overflow-wrap:anywhere]">
      {error && <p className="font-bold text-red-800">{error}</p>}
      {success && (
        <p className="font-bold text-green-900">{success}</p>
      )}
    </div>
  );
}
