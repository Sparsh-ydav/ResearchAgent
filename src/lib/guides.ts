/** Questions a section of a research paper usually answers, and the arithmetic of a word goal. */
export type Guide = { name: string; intro: string; questions: string[] };

const GUIDES: (Guide & { match: RegExp })[] = [
  {
    name: "abstract",
    match: /\b(?:abstract|executive summary)\b/i,
    intro: "The whole paper in one short paragraph. It is easiest to write last.",
    questions: [
      "What problem or question is the paper about?",
      "How did you study it?",
      "What did you find? Give the main result itself, not only its topic.",
      "What does that mean for the reader?",
    ],
  },
  {
    name: "literature review",
    match: /\b(?:literature|related (?:work|research|studies)|previous (?:work|research|studies)|state of the art|theoretical (?:background|framework))\b/i,
    intro: "What is already known, arranged by idea and not source by source.",
    questions: [
      "Which findings do most sources agree on?",
      "Where do they disagree, and what might explain it?",
      "How strong is the evidence, and how was it gathered?",
      "What has nobody answered yet, and how does your question follow from that?",
    ],
  },
  {
    name: "methodology",
    match: /\b(?:method(?:s|ology|ologies)?|materials|research design|experimental (?:design|setup)|procedure)\b/i,
    intro: "Enough detail for someone else to repeat what you did.",
    questions: [
      "What did you do, in what order, and with whom or what?",
      "How did you choose your sample, texts or data?",
      "How did you measure and analyse it?",
      "Why this method and not another one?",
      "What did you do about ethics, consent and possible bias?",
    ],
  },
  {
    // Before the others: "Results and discussion" is one section in many papers.
    name: "results and discussion",
    match: /\b(?:results?|findings)\b.*\bdiscussion\b/i,
    intro: "What you found, and what each finding means.",
    questions: [
      "What did you find for each part of your question?",
      "Which numbers, examples or quotations show it?",
      "How does each finding compare with your sources?",
      "What else could explain it?",
      "What do the limits of your study leave open?",
    ],
  },
  {
    name: "results",
    match: /\b(?:results?|findings)\b/i,
    intro: "What you found. What it means usually belongs in the discussion.",
    questions: [
      "What did you find for each part of your question?",
      "Which numbers, examples or quotations show it?",
      "Does the text point out what matters in every table and figure?",
      "What did not turn out as you expected?",
    ],
  },
  {
    name: "discussion",
    match: /\bdiscussion\b/i,
    intro: "What the results mean, and how far they can be trusted.",
    questions: [
      "How do the results answer your question?",
      "Where do they agree or disagree with your sources?",
      "What else could explain them?",
      "What are the limits of your study?",
      "What follows for practice, or for further research?",
    ],
  },
  {
    name: "conclusion",
    match: /\b(?:conclusions?|concluding|closing remarks)\b/i,
    intro: "The answer to your question, with nothing new in it.",
    questions: [
      "What is the answer to the question you set out with?",
      "Which finding supports it most?",
      "Why does it matter, and to whom?",
      "What should be studied next?",
    ],
  },
  {
    name: "introduction",
    match: /\b(?:introduction|introductory|background)\b/i,
    intro: "It takes the reader from a broad topic to your exact question.",
    questions: [
      "What is the topic, and why does it matter?",
      "What is known already, in a few sentences with sources?",
      "What is missing or unclear?",
      "What exactly is your question or aim?",
      "What will the rest of the paper do?",
    ],
  },
  {
    name: "references",
    match: /^(?:list of )?(?:references?(?: list)?|bibliography|works cited|literature cited)$/i,
    intro: "Every source you cite, once. The viva package sets this list for you from the approved sources.",
    questions: [
      "Is every source cited in the text on the Sources page?",
      "Has your professor approved each of them?",
      "Is every listed source really cited somewhere?",
      "Are authors, years and titles spelled as in the original?",
    ],
  },
];

const GENERAL: Guide = {
  name: "section",
  intro: "A few questions that help with most sections.",
  questions: [
    "What should the reader know at the end of this section?",
    "Which evidence or sources support each point?",
    "How does it connect to the section before and the one after?",
  ],
};

/** The guide for a section, found loosely by its title: "3. Research Methods" gets the one for methods. */
export function guideFor(title: string): Guide {
  const plain = title.replace(/^[\s\d.):–-]+/, "").trim();
  const both = GUIDES.find((g) => g.name === "results and discussion")!;
  return (both.match.test(plain) ? both : GUIDES.find((g) => g.match.test(plain))) ?? GENERAL;
}

export const MAX_GOAL = 100_000; // same as in set_word_goal()
export const GOAL_DOTS = 20;

/** Dots to fill, one for each full twentieth of the goal. */
export function goalDots(words: number, goal: number): number {
  return Math.max(0, Math.min(GOAL_DOTS, Math.floor((words * GOAL_DOTS) / goal)));
}

/** "1,500" gives 1500. Null if it isn't a goal the database takes. */
export function parseGoal(raw: string): number | null {
  const text = raw.trim().replace(/(?<=\d)[,\s](?=\d{3}(?:\D|$))/g, "");
  const goal = /^\d+$/.test(text) ? Number(text) : 0;
  return goal >= 1 && goal <= MAX_GOAL ? goal : null;
}
