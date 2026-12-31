import type { DiffPart } from "@/lib/diff";

/** Changed words in place: removed ones struck through, added ones underlined, and both said aloud. */
export function WordDiff({ parts }: { parts: DiffPart[] }) {
  return parts.map(({ op, text }, i) => {
    if (op === "same") return <span key={i}>{text}</span>;
    const Tag = op === "removed" ? "del" : "ins";
    return (
      <Tag key={i} className={`diff-${op}`}>
        <span className="sr-only">{op === "removed" ? " [removed: " : " [added: "}</span>
        {text}
        <span className="sr-only">] </span>
      </Tag>
    );
  });
}
