"use client";

import { useState } from "react";
import { guideFor } from "@/lib/guides";

/** Questions this section usually answers. Open while nothing is written, folded away after that. */
export function SectionGuide({ title, words, canEdit }: { title: string; words: number; canEdit: boolean }) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const { name, intro, questions } = guideFor(title);
  const open = chosen ?? words === 0;

  return (
    <details className="guide" open={open}>
      <summary
        onClick={(event) => {
          event.preventDefault();
          setChosen(!open);
        }}
      >
        {canEdit ? "What to write here" : "What to look for here"}
      </summary>
      <div className="guide-body">
        <p>{intro}</p>
        <ul aria-label={`Questions for ${name === "section" ? "this section" : `the ${name}`}`}>
          {questions.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ul>
        <p>These are common questions, not rules. Your subject may do it another way.</p>
      </div>
    </details>
  );
}
