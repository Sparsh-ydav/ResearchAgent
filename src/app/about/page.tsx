import type { Metadata } from "next";
import Link from "@/components/link";
import { StatusMark } from "@/components/editor/status-mark";
import { Avatar } from "@/components/site/avatar";
import { FigureImage } from "@/components/site/cursor-figure";
import { DotFigure } from "@/components/site/dot-figure";
import { figureForId, overlap } from "@/components/site/figures";
import { PublicPage } from "@/components/site/public-page";
import { Seal } from "@/components/site/seal";
import { CHANGED, EXAMPLE, REWRITTEN, chain } from "./chain";

export const metadata: Metadata = {
  title: "About",
  description: "ResearchMate keeps a research paper together with the record of how it was written. What that record proves, and what it doesn't.",
  alternates: { canonical: "/about" },
};

const LOG = chain(EXAMPLE);
const FORGED = chain(REWRITTEN);
const TOGETHER = overlap(1100);

const STEPS: [title: string, text: string, detail: React.ReactNode][] = [
  ["Open", "A professor names the project, sets a deadline and a citation style, and invites a student by email.", <>The paper starts with eight empty sections.</>],
  ["Write", "The student writes in the browser. The text saves by itself, and the professor reads the same page as it grows.", <StatusMark key="s" status="drafting" />],
  ["Talk", "Either of them can comment on a passage. The comment stays tied to those words when the text around them moves.", <>A comment can be resolved, but not deleted.</>],
  ["Decide", "If AI suggestions are switched on, the student can ask for a passage to be reworded. The answer waits beside the text until the professor approves or rejects it.", <>Before that, the app puts none of it in the paper.</>],
  ["Approve", "The student marks a section ready for review. The professor approves the text on screen. Editing it later sends it back to drafting.", <StatusMark key="a" status="approved" />],
  ["Defend", "The professor downloads the viva package: the paper with its sources, versions, comments, AI suggestions and timeline.", <>One PDF to read, one ZIP to check.</>],
];

const PROVES = [
  ["The entries agree with each other", "Every fingerprint is worked out again from its entry and the one before. An entry that was changed, moved, or taken out from between two others is found."],
  ["The paper follows from its edits", "Each section and each saved version is rebuilt from the recorded edits, starting from an empty page, and compared with the stored text."],
  ["Nothing changed since an earlier package", "The last fingerprint of an old package must still be somewhere in the new timeline. If it isn't, the record was rewritten in between."],
];
const DOES_NOT = [
  ["Who was at the keyboard", "The record names the account. It can't see who was sitting there, or whether someone was dictating."],
  ["Where the words came from", "Pasted text is recorded as an edit, like typed text. ResearchMate doesn't check for plagiarism or for text written by AI elsewhere."],
  ["That the paper is right", "An approved source is one the professor approved. It says nothing about whether the source is sound or was read with care."],
  ["That the site was honest", "Someone who controls the database could rewrite an entry and work out every fingerprint after it again, or cut off the latest ones. Only a package saved earlier would show it. So save one now and then, and keep it somewhere else."],
];

/** Made for this page: they belong to nobody. */
const PROJECTS = ["about-page-project-1", "about-page-project-3", "about-page-project-5", "about-page-project-2"];
const PEOPLE = ["about-page-person-1", "about-page-person-2", "about-page-person-3", "about-page-person-4", "about-page-person-5", "about-page-person-6"];

export default function AboutPage() {
  return (
    <PublicPage current="/about">
      <section className="stage about-stage" aria-labelledby="about-title">
        <h1 id="about-title" className="sr-only">
          Show your working. About ResearchMate
        </h1>
        <p className="giant giant-back" aria-hidden="true">
          Show your
        </p>
        <div className="fig-box about-figure">
          <FigureImage kind={5} seed={3} size="large" />
        </div>
        <p className="giant giant-front" aria-hidden="true">
          working.
        </p>
        <div className="stage-note">
          <p className="font-display text-[clamp(24px,calc(var(--u)*1.9),34px)] leading-[1.12] tracking-[-0.02em]">
            A research paper, kept together with the record of how it was written.
          </p>
          <p className="mt-4">For a professor and the student they supervise.</p>
          <a href="#record" className="btn-primary mt-5">
            See how the record works
          </a>
        </div>
      </section>

      <section className="about-why" aria-labelledby="why">
        <DotFigure dots={TOGETHER} className="about-why-figure" />
        <h2 id="why" className="giant about-title">
          Why it <span className="block">exists</span>
        </h2>
        <div className="about-why-text">
          <p className="font-display text-[clamp(26px,calc(var(--u)*2.2),38px)] leading-[1.15] tracking-[-0.015em]">
            At a viva, a student is asked how the paper came to say what it says.
          </p>
          <p>
            The answer is usually spread over email, old drafts and memory. ResearchMate keeps it in one place while the work is being done, so nobody has to
            reconstruct it afterwards.
          </p>
          <p>
            It does one job. It doesn&apos;t search for papers, check for plagiarism or match a paper to a journal.
          </p>
        </div>
      </section>

      <section className="about-steps" aria-labelledby="steps">
        <h2 id="steps" className="giant about-title">
          From empty page to viva
        </h2>
        <ol>
          {STEPS.map(([title, text, detail]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
              <p className="about-step-detail">{detail}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="about-record" aria-labelledby="record">
        <div className="about-record-head">
          <h2 id="record" className="giant about-title">
            Each entry <span className="block">holds the last</span>
          </h2>
          <div className="space-y-4">
            <p>
              Invites, edits, comments, reviews and decisions all become entries in a project&apos;s record. Each entry gets a fingerprint: 64 digits worked out from
              the entry and from the fingerprint before it. The method is SHA-256, a public standard. The same words always give the same digits, and nobody knows a way to find
              other words that give them too.
            </p>
            <p>So the entries hang together like links in a chain. Change one, and every fingerprint after it comes out different.</p>
          </div>
        </div>

        <h3 className="about-example-title">
          <span className="about-example-mark">Example data</span> Five entries, and the same five after someone rewrites the fourth
        </h3>
        <ol className="chain">
          {EXAMPLE.map((entry, i) => {
            const [real, forged] = [LOG[i], FORGED[i]];
            const same = real.hash === forged.hash;
            const differ = [...real.hash].filter((digit, k) => digit !== forged.hash[k]).length;
            return (
              <li key={entry.at}>
                <p className="chain-says">
                  <span className="chain-number">{i + 1}</span>
                  <span>
                    {entry.says}
                    {i === CHANGED && <span className="chain-rewrite">Rewritten: {REWRITTEN[i].says}</span>}
                  </span>
                </p>
                <div className="chain-seal">
                  <p>
                    As recorded <span className="tabular-nums">{real.hash.slice(0, 8)}…</span>
                  </p>
                  <Seal hash={real.hash} />
                </div>
                <div className="chain-seal">
                  <p>
                    After the rewrite{same ? ", the same" : <span className="tabular-nums"> {forged.hash.slice(0, 8)}…</span>}
                  </p>
                  {same ? <Seal hash={forged.hash} className="chain-same" /> : <Seal hash={forged.hash} unlike={real.hash} />}
                  {!same && <p className="chain-count">{differ} of 64 digits differ</p>}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="chain-verdict font-display">Entry 5 wasn&apos;t touched. Its fingerprint changed because the one before it did.</p>

        <details className="chain-details">
          <summary>Work it out yourself</summary>
          <p>
            This is the exact text behind each fingerprint above. Put one through any SHA-256 tool, without a line break at the end, and you get the digits below
            it. Real entries are made the same way, but hold more. Edits are the busiest kind: they get one entry per person and section every 15 minutes, with a fingerprint of all the section&apos;s edits so far.
          </p>
          <ol>
            {LOG.map(({ text, hash }, i) => (
              <li key={hash}>
                <span className="font-bold">Entry {i + 1}</span>
                <code>{text}</code>
                <code>{hash}</code>
              </li>
            ))}
          </ol>
        </details>
      </section>

      <section className="about-limits" aria-labelledby="limits">
        <h2 id="limits" className="giant about-title">
          What it proves, <span className="block">and what it doesn&apos;t</span>
        </h2>
        <div className="about-limits-grid">
          <div>
            <h3 className="part-title">It proves</h3>
            <dl>
              {PROVES.map(([title, text]) => (
                <div key={title}>
                  <dt>{title}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h3 className="part-title">It does not prove</h3>
            <dl className="about-hollow">
              {DOES_NOT.map(([title, text]) => (
                <div key={title}>
                  <dt>{title}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section className="about-dots" aria-labelledby="dots">
        <h2 id="dots" className="giant about-title">
          Made of dots
        </h2>
        <div className="about-dots-text">
          <p>
            Every project gets a figure drawn from its id: one of eight kinds of research figure, in one of 997 arrangements. Every person gets a disc drawn from
            theirs. Both are worked out, not uploaded, so they look the same each time.
          </p>
          <p>
            The type is STIX Two Text, which was drawn for scientific publishing, with Schibsted Grotesk beside it. Both are sent from this site, so your browser
            doesn&apos;t ask anyone else for them.
          </p>
        </div>
        <ul className="about-figures" aria-label="Example figures">
          {PROJECTS.map((id) => (
            <li key={id}>
              <FigureImage {...figureForId(id)} size="small" />
            </li>
          ))}
        </ul>
        <div className="about-people" aria-hidden="true">
          {PEOPLE.map((id) => (
            <Avatar key={id} id={id} size={96} />
          ))}
        </div>
      </section>

      <section className="about-end" aria-labelledby="next">
        <h2 id="next" className="giant about-title">
          Next
        </h2>
        <div className="flex flex-wrap gap-3">
          <Link href="/projects/new" prefetch={false} className="btn-primary">
            Start a project
          </Link>
          <Link href="/help" className="btn-outline">
            Read the guide
          </Link>
          <Link href="/privacy" className="btn-outline">
            See what is stored
          </Link>
        </div>
      </section>
    </PublicPage>
  );
}
