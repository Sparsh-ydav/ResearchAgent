/** A fingerprint drawn as dots, one per hex digit, sized by its value: 0 is a speck, f the largest. */
export function Seal({ hash, unlike, columns = 32, className }: { hash: string; /** Another fingerprint: digits that differ from it are drawn in the second colour. */ unlike?: string; columns?: number; className?: string }) {
  const rows = Math.ceil(hash.length / columns);
  return (
    <svg viewBox={`0 0 ${columns * 20} ${rows * 22}`} className={className} aria-hidden="true" focusable="false">
      {[...hash].map((digit, i) => (
        <circle
          key={i}
          cx={(i % columns) * 20 + 10}
          cy={Math.floor(i / columns) * 22 + 11}
          r={(1.2 + parseInt(digit, 16) * 0.53).toFixed(2)}
          className={unlike && unlike[i] !== digit ? "seal-differs" : undefined}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}
