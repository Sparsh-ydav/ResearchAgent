import type { SectionStatus } from "@/lib/database.types";

const COLOUR: Record<SectionStatus, string> = {
  not_started: "border-2 border-ink/45",
  drafting: "bg-ochre",
  ready_for_review: "bg-blue",
  approved: "bg-teal",
};

/** One dot for each section, in the paper's order and the colour of its status. The words beside it say the same. */
export function SectionDots({ sections, className = "" }: { sections: { id: string; status: SectionStatus }[]; className?: string }) {
  return (
    <span aria-hidden="true" className={`section-dots ${className}`}>
      {sections.map((s) => (
        <span key={s.id} className={COLOUR[s.status]} />
      ))}
    </span>
  );
}
