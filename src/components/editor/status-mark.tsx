import type { SectionStatus } from "@/lib/database.types";
import { STATUS_LABELS } from "@/lib/sections";

const DOTS: Record<SectionStatus, { filled: number; colour: string }> = {
  not_started: { filled: 0, colour: "" },
  drafting: { filled: 1, colour: "bg-ochre" },
  ready_for_review: { filled: 2, colour: "bg-blue" },
  approved: { filled: 3, colour: "bg-teal" },
};

/** A section's status in words, with three dots that fill up along the way. */
export function StatusMark({ status }: { status: SectionStatus }) {
  const { filled, colour } = DOTS[status];
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
      <span aria-hidden="true" className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`size-3 rounded-full ${i < filled ? colour : "border-2 border-ink/35"}`} />
        ))}
      </span>
      {STATUS_LABELS[status]}
    </span>
  );
}
