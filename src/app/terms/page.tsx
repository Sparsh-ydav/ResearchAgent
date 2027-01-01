// To the owner of this site: these terms are a plain first version. They were not written or checked
// by a lawyer, and they name no legal entity and no governing law. Have them checked before you rely
// on them.
import type { Metadata } from "next";
import Link from "@/components/link";
import { Sheet } from "@/components/sheet";
import { Contact, LastUpdated, PublicPage, Leaflet, type Topic } from "@/components/site/public-page";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for using ResearchMate, in plain words: your work stays yours, what isn't allowed, and what the site can't promise.",
  alternates: { canonical: "/terms" },
};

const SHORT = [
  "What you write stays yours.",
  "Use the site for real research work, and treat the people on it fairly.",
  "Your institution’s rules come first, also about AI.",
  "Keep copies of anything you can’t afford to lose.",
];

const TOPICS: Topic[] = [
  {
    id: "who",
    title: "Who may use it",
    body: (
      <>
        <p>
          Anyone who is writing a research paper or supervising one. If you are too young to agree to terms like these where you live, ask a parent, a guardian or
          your school first.
        </p>
        <p>
          Use your own name and an email address that belongs to you. Your account is for you alone, because the record shows what it did as your work. If
          someone else has used it, tell your professor and <Contact />.
        </p>
      </>
    ),
  },
  {
    id: "yours",
    title: "Your work stays yours",
    body: (
      <>
        <p>
          Using ResearchMate doesn&apos;t change who owns a paper, a comment or a file. Agreements you have with your co-authors or your institution still count.
        </p>
        <p>
          You allow the site to do what it needs to work: store what you add, show it to the people on the project, put it in the downloads they make, and send a
          passage to the AI when a student asks for a suggestion. Nothing more.
        </p>
        <p>Only add files and text that you are allowed to share with the people on the project.</p>
      </>
    ),
  },
  {
    id: "not-allowed",
    title: "What isn’t allowed",
    body: (
      <ul>
        <li>Pretending to be someone else, or letting someone else write as you.</li>
        <li>Trying to change, forge or get around the record, or presenting an altered viva package as a real one.</li>
        <li>Opening, or trying to open, projects and accounts you haven&apos;t been given access to.</li>
        <li>Adding anything unlawful, or anything that harasses or threatens people.</li>
        <li>Adding personal data about people in your study, unless you have permission to keep it here.</li>
        <li>Overloading the site, or using it to send messages people didn&apos;t ask for.</li>
      </ul>
    ),
  },
  {
    id: "guests",
    title: "Guest accounts",
    body: (
      <>
        <p>
          A guest account lives in one browser. If you clear the browser&apos;s data, the account and its projects can&apos;t be opened again, by you or anyone
          else.
        </p>
        <p>Guests can create up to five projects. They can&apos;t accept invites, add PDF files or ask for AI suggestions. Sign in with your email for that.</p>
      </>
    ),
  },
  {
    id: "ai",
    title: "AI suggestions and your institution’s rules",
    body: (
      <>
        <p>
          Many institutions have rules about using AI in papers and theses. You are responsible for following yours, and for saying where AI was used if they
          ask you to. The viva package lists every suggestion that was asked for here, to help with that.
        </p>
        <p>
          Suggestions can be wrong. The student who asks and the professor who approves decide what goes in the paper, and answer for it.{" "}
          <Link href="/privacy#ai">What is sent to Google</Link> is described on the privacy page.
        </p>
      </>
    ),
  },
  {
    id: "record",
    title: "The record",
    body: (
      <>
        <p>
          Edits, comments, reviews and decisions are kept in the project&apos;s record and can&apos;t be deleted one by one. If you work in a project, you
          accept that what you do there stays in its record, also after you leave.
        </p>
        <p>
          The record shows what happened on this site. <Link href="/about#limits">It doesn&apos;t prove everything</Link>, and no examiner or institution has
          to accept it.
        </p>
      </>
    ),
  },
  {
    id: "availability",
    title: "No promise that it is always there",
    body: (
      <>
        <p>
          The site is offered as it is. It may be slow, stop for a while, change, or close. Please don&apos;t depend on it on the day of a deadline: download your
          paper well before.
        </p>
        <p>As far as the law allows, the person who runs this site isn&apos;t responsible for losses that come from using it. Rights that the law gives you stay as they are.</p>
      </>
    ),
  },
  {
    id: "ending",
    title: "Ending",
    body: (
      <>
        <p>
          You can stop at any time and close your account on <Link href="/account" prefetch={false}>your account page</Link>.{" "}
          <Link href="/privacy#endings">What is erased and what stays</Link> is on the privacy page.
        </p>
        <p>The person who runs this site may close an account that breaks these terms, or remove content that is against the law.</p>
      </>
    ),
  },
  {
    id: "contact",
    title: "Changes and questions",
    body: (
      <>
        <p>These terms can change. The date at the top shows when they last did. If you go on using the site after that, the new version applies.</p>
        <p>
          For questions, or to report something, contact <Contact />.
        </p>
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <PublicPage current="/terms">
      <Sheet figure={7} title="Terms of use">
        <h2 className="mb-4 font-bold">In short</h2>
        <ul className="in-short">
          {SHORT.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <LastUpdated />
      </Sheet>
      <Leaflet topics={TOPICS} />
    </PublicPage>
  );
}
