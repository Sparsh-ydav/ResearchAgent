import { StatusMark } from "@/components/editor/status-mark";
import { WordDiff } from "@/components/word-diff";
import { formatReferences, type CitedSource } from "@/lib/citations";
import { diffWords } from "@/lib/diff";
import { GOAL_DOTS, goalDots } from "@/lib/guides";
import type { SectionStatus } from "@/lib/database.types";
import { CITATION_STYLES, CITATION_STYLE_LABELS } from "@/lib/validation";

/* The examples are made with the same code as the app, from text written for this page. */

function Dots({ filled, hollow = 0, colour }: { filled: number; hollow?: number; colour: string }) {
  return (
    <span className="figure-dots" aria-hidden="true" style={{ color: `var(--color-${colour})` }}>
      {Array.from({ length: filled + hollow }, (_, i) => (
        <i key={i} className={i < filled ? undefined : "hollow"} />
      ))}
    </span>
  );
}

const PATH: [SectionStatus, string][] = [
  ["not_started", "Nobody has written in it."],
  ["drafting", "Starts with the first edit."],
  ["ready_for_review", "The student says: please read this."],
  ["approved", "The professor says: this is fine as it stands."],
];

export function StatusPath() {
  return (
    <figure className="figure">
      <ol className="figure-path">
        {PATH.map(([status, text]) => (
          <li key={status}>
            <strong>
              <StatusMark status={status} />
            </strong>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </figure>
  );
}

export function SaveStates() {
  return (
    <figure className="figure">
      <dl className="figure-rows">
        <div>
          <dt className="font-bold">Saving…</dt>
          <dd>Your last words are on their way. This usually takes a second or two.</dd>
        </div>
        <div>
          <dt className="font-bold">Saved</dt>
          <dd>Everything you typed has arrived. You can close the page.</dd>
        </div>
        <div>
          <dt className="font-bold text-red-800">Not saved, retrying…</dt>
          <dd>The site can&apos;t be reached. Your words are kept in this browser and sent when it can. You can go on writing.</dd>
        </div>
        <div>
          <dt className="font-bold text-red-800">Not saved</dt>
          <dd>The site answered, but couldn&apos;t take the edit. The reason is beside it, with what to do next.</dd>
        </div>
      </dl>
    </figure>
  );
}

export function OfflineFigure() {
  return (
    <figure className="figure figure-stock">
      <Dots filled={9} hollow={3} colour="blue" />
      <figcaption>
        <strong>Example.</strong> Twelve edits, one dot each. Nine are saved. The connection drops, so the last three wait in the browser. When it returns they
        are sent in order, and every dot fills.
      </figcaption>
    </figure>
  );
}

export function GoalFigure() {
  const [words, goal] = [640, 1000];
  const filled = goalDots(words, goal);
  return (
    <figure className="figure figure-stock">
      <Dots filled={filled} hollow={GOAL_DOTS - filled} colour="blue" />
      <figcaption>
        <strong>Example.</strong> {words} words of a {goal.toLocaleString("en-GB")}-word goal. There are always {GOAL_DOTS} dots, so here each one is {goal / GOAL_DOTS} words.
      </figcaption>
    </figure>
  );
}

const SOURCE: CitedSource = { kind: "doi", title: "Computing machinery and intelligence", authors: "Turing, A. M.", year: 1950, link: "https://doi.org/10.1093/mind/LIX.236.433" };

export function ReferenceFigure() {
  return (
    <figure className="figure">
      <dl className="figure-rows">
        {CITATION_STYLES.map((style) => (
          <div key={style}>
            <dt className="font-bold">{CITATION_STYLE_LABELS[style]}</dt>
            <dd className="font-display [overflow-wrap:anywhere]">
              {formatReferences([SOURCE], style)[0].segments.map(({ text, italic }, i) => (italic ? <i key={i}>{text}</i> : text))}
            </dd>
          </div>
        ))}
      </dl>
      <figcaption>
        One source as the app sets it in each style. Journal, publisher and page numbers aren&apos;t stored, so the entries leave them out. Add them yourself if
        your department wants them.
      </figcaption>
    </figure>
  );
}

export function CommentFigure() {
  return (
    <figure className="figure figure-stock">
      <p className="figure-paper">
        Rainfall was measured at two stations. <span className="figure-note">The second station stood in the shade</span>, so its readings were corrected.
      </p>
      <p className="mt-4 border-l-[3px] border-ochre pl-3 text-base">
        <strong>Professor:</strong> By how much, and how did you decide that?
      </p>
      <figcaption>
        <strong>Example.</strong> Words with an open comment are marked in yellow. Click them and the comment opens.
      </figcaption>
    </figure>
  );
}

export function SuggestionFigure() {
  const parts = diffWords("Due to the fact that the plots were dry, growth was slower.", "Because the plots were dry, growth was slower.");
  return (
    <figure className="figure figure-stock">
      <p className="figure-paper">
        <WordDiff parts={parts} />
      </p>
      <figcaption>
        <strong>Example.</strong> A suggestion to tighten a sentence, as the professor sees it: what would go is struck through, what would come is underlined.
      </figcaption>
    </figure>
  );
}

const VERSIONS: [number: number, words: number, text: string, colour: string][] = [
  [1, 80, "First draft", "ink"],
  [2, 210, "Saved before a big change", "teal"],
  [3, 130, "Half of it cut", "ink"],
  [4, 210, "Version 2 restored", "teal"],
];

export function VersionFigure() {
  return (
    <figure className="figure">
      <ol className="figure-rows">
        {VERSIONS.map(([number, words, text, colour]) => (
          <li key={number}>
            <span>
              <strong>Version {number}</strong>
              <span className="block text-base">{text}</span>
            </span>
            <span>
              <Dots filled={words / 10} colour={colour} />
              <span className="text-base">{words} words</span>
            </span>
          </li>
        ))}
      </ol>
      <figcaption>
        <strong>Example.</strong> One dot is ten words. Restoring version 2 adds version 4 with the same text. Version 3 stays in the list.
      </figcaption>
    </figure>
  );
}

const KEYS: [does: string, keys: string[]][] = [
  ["Bold", ["Ctrl", "B"]],
  ["Italic", ["Ctrl", "I"]],
  ["Link", ["Ctrl", "K"]],
  ["Undo", ["Ctrl", "Z"]],
  ["Heading, or ## and a space", ["Ctrl", "Alt", "2"]],
  ["Subheading, or ### and a space", ["Ctrl", "Alt", "3"]],
  ["Ordinary text", ["Ctrl", "Alt", "0"]],
  ["Bulleted list, or - and a space", ["Ctrl", "Shift", "8"]],
  ["Numbered list, or 1. and a space", ["Ctrl", "Shift", "7"]],
  ["Quote, or > and a space", ["Ctrl", "Shift", "B"]],
  ["Choose from a list, in an empty paragraph", ["/"]],
  ["Comment on the selected words", ["Ctrl", "Alt", "M"]],
  ["Send the comment or reply you are writing", ["Ctrl", "Enter"]],
  ["From the text to the toolbar, then the arrow keys", ["Shift", "Tab"]],
  ["Section before or after", ["Alt", "Page Up / Down"]],
  ["Leave focus mode, or close a panel", ["Esc"]],
  ["Show all shortcuts", ["Ctrl", "/"]],
];

export function KeyTable() {
  return (
    <table className="plain-table">
      <thead>
        <tr>
          <th scope="col">What it does</th>
          <th scope="col">Keys</th>
        </tr>
      </thead>
      <tbody>
        {KEYS.map(([does, keys]) => (
          <tr key={does}>
            <td>{does}</td>
            <td className="keys">
              {keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
