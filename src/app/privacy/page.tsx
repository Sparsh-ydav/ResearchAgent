import type { Metadata } from "next";
import Link from "@/components/link";
import { Sheet } from "@/components/sheet";
import { Contact, LastUpdated, PublicPage, Leaflet, type Topic } from "@/components/site/public-page";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What ResearchMate stores, who can see it, how long it is kept, and what happens when a project is deleted or an account is closed.",
  alternates: { canonical: "/privacy" },
};

const SHORT = [
  "Only the people on a project can open it.",
  "Your profile is visible to people you share a project with, and to nobody else.",
  "Every edit is kept, with your name and the time. That record is what the site is for.",
  "A passage goes to Google’s Gemini only when a student asks for a suggestion on it.",
  "There are no adverts, analytics or trackers.",
];

const VISIBLE: [what: string, who: string][] = [
  ["Your name, email address and profile", "People you share a project with. After you leave a project, the people still on it, because your name is in its record."],
  ["The paper, its versions, comments, sources, PDFs and AI suggestions", "Everyone on the project."],
  ["The record of who did what and when", "Everyone on the project. Its professor can also download all of it as a viva package, with the names and email addresses of the people in it."],
  ["Email addresses that were invited", "Everyone on the project, because invites are part of its record."],
  ["Which section you have open now", "People who have the same project open. It isn’t kept."],
  ["When you last read a comment thread", "Only you."],
  ["The title of a deleted project, and who deleted it", "The people who were on it."],
  ["A message sent from the contact page", "Only the person who runs this site."],
];

const PLACES: [place: string, what: string][] = [
  ["Supabase", "The database, the PDFs, messages from the contact page and the sign-in system. For each sign-in it also notes the time, the IP address and the browser."],
  ["The company that hosts this site", "It sends you the pages, so it sees your IP address and which page you asked for, as any web host does."],
  ["The email service", "Your address and the message, when a sign-in link or an invite is sent."],
  ["Google’s Gemini", "Passages that a student asks a suggestion for, if suggestions are switched on."],
  ["Your browser", "The cookie that keeps you signed in, words that aren’t saved yet, and the small choices above."],
];

const TOPICS: Topic[] = [
  {
    id: "who-can-see",
    title: "Who can see what",
    body: (
      <>
        <table className="plain-table">
          <thead>
            <tr>
              <th scope="col">What</th>
              <th scope="col">Who can see it</th>
            </tr>
          </thead>
          <tbody>
            {VISIBLE.map(([what, who]) => (
              <tr key={what}>
                <th scope="row">{what}</th>
                <td>{who}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          The person who runs this site can reach the database, and so everything in it. A student never sees another student&apos;s project unless both are on
          it.
        </p>
      </>
    ),
  },
  {
    id: "stored",
    title: "What is stored",
    body: (
      <>
        <h3>About you</h3>
        <ul>
          <li>Your email address and the name you go by. A guest has no email address.</li>
          <li>Whether you said you are mostly a student or a professor.</li>
          <li>Your profile, if you fill it in: where you work or study, your field, a few lines about you, a website and an ORCID iD.</li>
          <li>A daily total of how much you added, so that one account can&apos;t fill the site.</li>
          <li>If you write to us on the contact page: the name, email address and message you enter there, and the time.</li>
        </ul>
        <h3>In a project</h3>
        <ul>
          <li>The text, with every edit, who made it and when.</li>
          <li>Saved versions, word goals, comments and replies.</li>
          <li>Sources, uploaded PDFs, and the professor&apos;s review notes.</li>
          <li>Each request for an AI suggestion: the passage, the answer, the model that wrote it, the decision and the note.</li>
          <li>The email addresses of people who were invited.</li>
          <li>A record of who did what and when.</li>
        </ul>
        <p>No password is stored, because there are none. You sign in with a link sent to your email address.</p>
      </>
    ),
  },
  {
    id: "profiles",
    title: "Your profile",
    body: (
      <>
        <p>
          There is no public profile and no directory of people. Your profile opens only for people you share a project with, and for people on a project whose
          record has your name in it.
        </p>
        <p>
          It shows what you wrote there, and what you did in the projects you both belong to. Someone who shares one project with you doesn&apos;t learn about
          your others. Everything beyond your name is optional, and you can change it on <Link href="/account" prefetch={false}>your account page</Link>.
        </p>
      </>
    ),
  },
  {
    id: "ai",
    title: "AI suggestions",
    body: (
      <>
        <p>
          When a student selects a passage and asks for a suggestion, that passage is sent to Google&apos;s Gemini, with an instruction such as “fix grammar”.
          Names, email addresses and the rest of the paper aren&apos;t added to it. If the passage itself contains them, they go along.
        </p>
        <p>
          What Google may do with it is set by <a href="https://ai.google.dev/gemini-api/terms">the Gemini API terms</a>, and depends on the plan this site uses.
          Don&apos;t ask for a suggestion on a passage with personal or confidential data in it.
        </p>
        <p>Nothing is sent while you type, read or comment. If suggestions are switched off on this site, nothing is sent at all.</p>
      </>
    ),
  },
  {
    id: "browser",
    title: "Cookies and browser storage",
    body: (
      <>
        <p>There are no advertising or tracking cookies, so there is no banner asking about them. The site uses only what it needs to work:</p>
        <ul>
          <li>
            <strong>A sign-in cookie.</strong> It keeps you signed in for up to 400 days after your last visit, or until you sign out.
          </li>
          <li>
            <strong>A short-lived cookie while you sign in.</strong> It ties the link in your email to the browser you asked from.
          </li>
          <li>
            <strong>Words that aren&apos;t saved yet.</strong> They stay in your browser&apos;s storage until they have been saved, so a lost connection or a
            closed tab doesn&apos;t lose them.
          </li>
          <li>
            <strong>Small choices.</strong> Whether the panel beside the text is open, and your email address if you tick the box to remember it.
          </li>
        </ul>
        <p>
          <strong>If you are a guest, the cookie is the only key to your account.</strong> Clear it, and nobody can open those projects again.
          Signing in with an email address first keeps them.
        </p>
        <p>On a shared computer, sign out when you finish.</p>
      </>
    ),
  },
  {
    id: "where",
    title: "Where it is kept",
    body: (
      <>
        <table className="plain-table">
          <thead>
            <tr>
              <th scope="col">Where</th>
              <th scope="col">What it holds or sees</th>
            </tr>
          </thead>
          <tbody>
            {PLACES.map(([place, what]) => (
              <tr key={place}>
                <th scope="row">{place}</th>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>Your data isn&apos;t sold, and isn&apos;t passed to anyone else. To learn which country the database is in, ask <Contact />.</p>
      </>
    ),
  },
  {
    id: "how-long",
    title: "How long it is kept",
    body: (
      <>
        <p>
          Nothing is deleted by itself after a time. Projects and accounts stay until someone deletes or closes them, and guest accounts stay too, even when
          their cookie is gone.
        </p>
        <p>Messages from the contact page stay until the person who runs this site deletes them.</p>
        <p>
          Inside a project, edits, versions, comments, suggestions and the record can&apos;t be changed or deleted one by one, not even by the professor. They
          are the evidence for a viva. So don&apos;t put anything in a project that may have to be taken out later.
        </p>
      </>
    ),
  },
  {
    id: "endings",
    title: "Deleting, leaving and closing",
    body: (
      <>
        <h3>When a project is deleted</h3>
        <p>
          Its professor can delete it. It disappears for everyone at once, and invites that weren&apos;t used stop working. The paper, the files and the record
          are kept, and the professor can restore them at any time.
        </p>
        <p>
          A deleted project can also be removed for good, with its files, but only if nobody else has ever worked in it. Otherwise one person could destroy
          another&apos;s work.
        </p>
        <h3>When someone leaves a project</h3>
        <p>
          A student can leave, and the professor can take a student off. Either way they can&apos;t open the project any more. What they wrote stays in the paper
          and the record, under their name.
        </p>
        <h3>When an account is closed</h3>
        <ul>
          <li>Your email address, your profile and your sign-in are erased. Your name becomes “Former member”.</li>
          <li>Projects that only you ever worked in are removed for good, with their files.</li>
          <li>You are taken off projects where you are the student. What you wrote stays there.</li>
          <li>
            If you supervise a project that others have worked in, you have to delete it first. Once your account is closed, nobody can restore it.
          </li>
        </ul>
        <p>
          Older lines in a project&apos;s record can still hold your name or email address, for example the line that says you were invited or that you left.
          They can&apos;t be edited, because changing one line would break the fingerprint of every later one. Viva packages that were downloaded before also
          keep what they held.
        </p>
        <p>Messages you sent from the contact page aren&apos;t tied to your account, so closing it doesn&apos;t erase them. Ask, and they will be.</p>
        <p>If the database has backups, what was erased stays in them until they are replaced.</p>
      </>
    ),
  },
  {
    id: "rights",
    title: "Your rights, and how to use them",
    body: (
      <>
        <p>The law where you live may give you rights over data about you. This is how to use the common ones here:</p>
        <ul>
          <li>
            <strong>See it.</strong> Your account page and your profile show what people can see about you. Each project&apos;s activity page shows what you
            did there. For anything else that is stored, ask.
          </li>
          <li>
            <strong>Correct it.</strong> Change your name and profile on <Link href="/account" prefetch={false}>your account page</Link>. A new name is noted in
            the record of each of your projects.
          </li>
          <li>
            <strong>Take it with you.</strong> Download the paper from its “Read &amp; download” page. A professor can download the whole record as a viva
            package. For anything else, ask.
          </li>
          <li>
            <strong>Erase it.</strong> Close your account at the bottom of <Link href="/account" prefetch={false}>your account page</Link>. <a href="#endings">Some lines stay</a>, as described above.
          </li>
          <li>
            <strong>Object or complain.</strong> <Link href="/contact">Write to us</Link> first if you like. You may also be able to complain to the data protection authority where you live.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "contact",
    title: "Questions and requests",
    body: (
      <>
        <p>
          To ask what is stored about you, or to have something corrected or erased that you can&apos;t change yourself, contact <Contact />.
        </p>
        <p>
          Your message is stored with the name and email address you enter and the time. Only the person who runs this site can read it. It stays until they
          delete it, and you can ask for that.
        </p>
        <p>When this page changes, the date at the top changes with it.</p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <PublicPage current="/privacy">
      <Sheet figure={3} title="Privacy">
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
