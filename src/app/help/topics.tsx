import Link from "@/components/link";
import { Avatar } from "@/components/site/avatar";
import { Contact, type Topic } from "@/components/site/public-page";
import { CommentFigure, GoalFigure, KeyTable, OfflineFigure, ReferenceFigure, SaveStates, StatusPath, SuggestionFigure, VersionFigure } from "./figures";

/* Every button and label named here is printed the same way in the app. Change them together. */

const STUDENTS: Topic[] = [
  {
    id: "accept-an-invite",
    title: "Accept an invite",
    body: (
      <>
        <ol>
          <li>Open the link your professor sent you, or the one in the email.</li>
          <li>Sign in with the address the invite was sent to. It doesn&apos;t work with any other.</li>
          <li>Press “Accept invitation”. The project is now in your list.</li>
        </ol>
        <p>An invite works once and expires after 7 days. If yours has expired, or went to the wrong address, ask your professor for a new one.</p>
      </>
    ),
  },
  {
    id: "write-a-section",
    title: "Write a section",
    body: (
      <>
        <p>
          A paper is a list of sections. Open one from the project&apos;s Paper page and type. The toolbar above the text has headings, lists, quotes and links. In
          an empty paragraph you can also type / and choose from a list.
        </p>
        <ul>
          <li>The outline beside the text lists every section, and the headings of the one you are in. On a phone, press “Outline”.</li>
          <li>“What to write here” has questions that a section like this usually answers.</li>
          <li>“Focus” hides everything but the text. Press Esc to come back.</li>
        </ul>
        <p>Each section opens by itself, so one that gets very long is easier to work with when it is split in two.</p>
      </>
    ),
  },
  {
    id: "saving",
    title: "Know that your work is saved",
    body: (
      <>
        <p>The text saves by itself, about a second after you stop typing. There is no save button. What it says above the text means this:</p>
        <SaveStates />
      </>
    ),
  },
  {
    id: "offline",
    title: "Write without a connection",
    body: (
      <>
        <p>
          If the connection drops while a section is open, go on writing. Your edits wait in the browser and are sent when the connection is back. They survive a
          closed tab or a crash too: open the same section in the same browser, and they come back.
        </p>
        <OfflineFigure />
        <p>
          You can&apos;t open a section while you are offline, and the waiting edits are in that one browser only. Before you change computers, wait until it
          says “Saved”.
        </p>
      </>
    ),
  },
  {
    id: "cite-sources",
    title: "Add and cite sources",
    body: (
      <>
        <ol>
          <li>On the project&apos;s Sources page, add a PDF, a DOI or a web address, with its title, authors and year.</li>
          <li>While you write, press “Cite” in the toolbar and pick the source. The citation goes in at the cursor, in the style of the project.</li>
          <li>Your professor approves each source, or questions it with a note.</li>
        </ol>
        <p>
          The reference list is made from approved sources. Write authors as “Okafor, N.; Smith, J.” so that names come out right. A citation in the text is
          ordinary text: if you correct a source later, or its number changes, correct the citation too.
        </p>
        <ReferenceFigure />
        <p>Made a mistake in a source? Correct its details, or withdraw it, and it leaves the list. A corrected source needs a new review.</p>
      </>
    ),
  },
  {
    id: "word-goals",
    title: "Set a word goal",
    body: (
      <>
        <p>Press “Set a goal” below the text and enter a number of words. Each section has its own goal, and anyone on the project can change it.</p>
        <GoalFigure />
        <p>A goal is only a guide. Nothing stops you from writing more or less.</p>
      </>
    ),
  },
  {
    id: "comments",
    title: "Comment and reply",
    body: (
      <>
        <p>Select some words and press “Comment”. Your professor can do the same in your text. Replies stay together in one thread beside the words they are about.</p>
        <CommentFigure />
        <p>
          When a thread is settled, press “Resolve”. It moves to the resolved ones, where anyone can open it again. Comments can&apos;t be edited or deleted, so
          read yours once before you send it.
        </p>
        <p>New comments are counted beside the section, on the project&apos;s page and in your list of projects, until you have opened them.</p>
      </>
    ),
  },
  {
    id: "ai-suggestions",
    title: "Ask for an AI suggestion",
    body: (
      <>
        <p>
          Select words within one paragraph and press “Improve”. Then choose “Improve clarity”, “Fix grammar” or “Tighten”. The answer appears beside the text,
          and waits there for your professor.
        </p>
        <SuggestionFigure />
        <h4>Why the professor decides</h4>
        <p>
          The paper is yours, and you will have to defend it. So nothing the AI writes goes in unseen: your professor reads each suggestion, approves or rejects
          it, and the decision is kept in the record with the original words. At a viva you can show exactly where AI was used and who agreed to it.
        </p>
        <h4>Good to know</h4>
        <ul>
          <li>The words you select are sent to Google&apos;s Gemini. <Link href="/privacy#ai">What that means for privacy</Link></li>
          <li>An answer that changes a citation, a number or a link is thrown away before anyone sees it.</li>
          <li>If you change the original words while a suggestion waits, it can no longer be approved.</li>
          <li>You can ask 20 times an hour. Guests can&apos;t ask.</li>
          <li>Your institution may have its own rules about AI. They come first.</li>
        </ul>
      </>
    ),
  },
  {
    id: "versions",
    title: "Save, compare and restore versions",
    body: (
      <>
        <p>
          A version is a copy of a section at one moment. Some are saved by themselves: when the status changes, when an AI suggestion is approved, and now and then
          while you write. Press “Save version” under Versions to keep one yourself, for example before a big cut.
        </p>
        <VersionFigure />
        <p>
          “See versions” lists them all, and shows side by side what changed. Only the student can restore one. Nothing is lost by it: the text you replace
          stays in the list. Comments made since that version lose their place in the text, but can still be read.
        </p>
      </>
    ),
  },
  {
    id: "ready-for-review",
    title: "Mark a section ready for review",
    body: (
      <>
        <p>Press “Mark ready for review” above the text. Your professor sees in their list that it is waiting. Until they approve it, you can take it back with “Back to drafting”.</p>
        <StatusPath />
        <p>If you change an approved section, it goes back to drafting and needs approval again, because the approval was for the text your professor read.</p>
      </>
    ),
  },
  {
    id: "download-the-paper",
    title: "Read and download the paper",
    body: (
      <>
        <p>
          “Read &amp; download” shows the whole paper on one page, with its reference list. Download it from there as a PDF or a Word document, or print it. Anyone on
          the project can, at any time.
        </p>
        <p>The names on the paper come from your account, so check that yours is right before you hand it in.</p>
      </>
    ),
  },
];

const PROFESSORS: Topic[] = [
  {
    id: "create-a-project",
    title: "Create a project",
    body: (
      <>
        <p>
          Press “New project” in your list and give it a title. A description, a deadline and a citation style are optional, and you can change them later under
          Settings. The paper starts with eight usual sections. You and your student can add, move and rename sections, and remove one that nobody has written in.
        </p>
        <p>
          Whoever creates a project is its professor. Roles belong to the project, so the same account can supervise one paper and write another.
        </p>
      </>
    ),
  },
  {
    id: "invite-a-student",
    title: "Invite a student",
    body: (
      <>
        <p>
          Enter their email address under Settings, and press “Send invite”. The site emails them if it can. You also get a link that you can send yourself. It
          works once, only for that address, and for 7 days.
        </p>
        <p>
          You can cancel an invite that hasn&apos;t been used, invite more than one student, and take a student off the project. What they wrote stays.
        </p>
      </>
    ),
  },
  {
    id: "read-along",
    title: "Read along and comment",
    body: (
      <>
        <p>
          Open a section while your student writes, and the text grows in front of you. You can&apos;t type in it: the words have to be the student&apos;s. Select
          some and press “Comment” to say something about them.
        </p>
        <p>Under the text you see who has the section open now. Your list of projects shows what is waiting for you: sections, suggestions, sources and new comments.</p>
      </>
    ),
  },
  {
    id: "review-sources",
    title: "Review sources",
    body: (
      <p>
        On the Sources page, open each source and press “Review”. Approve it, or question it and say what should change. Only approved sources go into the
        reference list. If its details are corrected afterwards, the source comes back to you for a new review.
      </p>
    ),
  },
  {
    id: "decide-on-suggestions",
    title: "Decide on AI suggestions",
    body: (
      <>
        <p>
          When your student asks for a suggestion, it waits under Suggestions in that section. Read what would go and what would come, and press “Approve” or
          “Reject”. You can add a note. An approved suggestion goes straight into the text. Both decisions are final and kept in the record.
        </p>
        <p>“Conflict” means the original words have changed since. The suggestion no longer fits, so you can only reject it.</p>
      </>
    ),
  },
  {
    id: "approve-a-section",
    title: "Approve a section",
    body: (
      <>
        <p>
          Once the student has marked a section ready for review, press “Approve” or “Send back to drafting” above the text. You approve the text on your screen.
          If it changed while you were reading, the site tells you and asks you to look again.
        </p>
        <p>
          Before it accepts an approval, the site rebuilds the section from every recorded edit and checks that it is the same text. If not, it refuses.
        </p>
      </>
    ),
  },
  {
    id: "viva-package",
    title: "Make the viva package",
    body: (
      <>
        <p>
          On the Viva package page, press “Generate viva package”. You get a PDF to read or print, and a ZIP that also holds the records as data. Save both:
          the site doesn&apos;t keep a copy.
        </p>
        <p>In it are the paper, its sources, every version, every AI request and decision, every comment, and the timeline of the project.</p>
        <h4>What its checks prove</h4>
        <ul>
          <li>
            <strong>“The activity log is intact.”</strong> Each entry fits its own fingerprint and the entry before it. None was changed or taken out from
            between two others.
          </li>
          <li>
            <strong>“Every text matches its recorded edits.”</strong> Each section and version was rebuilt from the edits and came out the same.
          </li>
        </ul>
        <p>
          The ZIP has a small program, check-chain.py, with which an examiner can repeat the first check without this site. The checks don&apos;t prove who was
          typing, or where the words came from. <Link href="/about#limits">What the record does and doesn&apos;t prove</Link>
        </p>
        <p>
          Generate one now and then while the paper grows, and keep it. The latest fingerprint of an older package must still be in a newer one. That shows that
          nothing before it was rewritten in the meantime.
        </p>
      </>
    ),
  },
  {
    id: "delete-a-project",
    title: "Delete and restore a project",
    body: (
      <>
        <p>
          Press “Delete” beside the project in your list, or under Settings. If someone else is on it, you type its title first. It disappears for
          everyone, and invites that weren&apos;t used stop working.
        </p>
        <p>
          Nothing is destroyed. Under “Deleted projects” you can restore it at any time, with its whole record. If nobody else has ever worked in it, you can also
          remove it for good there. That can&apos;t be undone.
        </p>
      </>
    ),
  },
];

const PEOPLE = ["help-page-person-1", "help-page-person-2", "help-page-person-3", "help-page-person-4"];

const EVERYONE: Topic[] = [
  {
    id: "practice",
    title: "Try it as a student",
    body: (
      <>
        <p>
          “Try as a student (guest)” on the front page opens a practice project: a paper to write, with word goals and a source to cite. You don&apos;t need an email
          address or an invite. Everyone has one practice project of their own, and nobody else can open it.
        </p>
        <p>
          Its professor is made up, so nobody reads your text or approves it. Delete the project under Settings when you are done. That is for good, and you can
          start a new one.
        </p>
      </>
    ),
  },
  {
    id: "guest-accounts",
    title: "Use a guest account",
    body: (
      <>
        <p>
          “Use as a professor (guest)” on the front page opens a temporary account without an email address. It lives in that one browser. If you clear the browser&apos;s
          data, nobody can open its projects again.
        </p>
        <p>
          Guests can create up to five projects, but can&apos;t accept an invite, add PDF files or ask for AI suggestions. To keep what you made, press “Sign in
          with email” and use an address that is new here: the same account, with its projects, becomes yours for good. If the address already has an account,
          you switch to that one and the guest projects stay behind.
        </p>
      </>
    ),
  },
  {
    id: "signing-in",
    title: "Sign in",
    body: (
      <>
        <p>
          There are no passwords. Say whether you are a student or a professor, enter your email address, and open the link you get in the same browser. It works once, for one hour. If you
          asked more than once, use the newest.
        </p>
        <p>
          “Student” or “professor” only decides what you see first, and you can change it on your account page. On each project, whoever creates it is the
          professor, and whoever they invite is the student.
        </p>
        <p>You normally stay signed in there until you sign out. Signing out in one browser doesn&apos;t sign out your other devices.</p>
      </>
    ),
  },
  {
    id: "signed-out-while-writing",
    title: "Signed out while writing",
    body: (
      <>
        <p>
          If your session ends while a page is open, the page stays as it is and a message tells you. It says how many of your edits haven&apos;t reached the
          server yet. They are kept in the browser. Ask for a sign-in link right there, open it in the same browser, and the page carries on by itself.
        </p>
        <p>
          If someone else signs in in the same browser, nothing on your page is saved in their name. Your edits wait until you sign in there again and open the
          section.
        </p>
        <p>When you sign out yourself, the site first sends your last edits. If it can&apos;t, it asks before it goes on.</p>
        <p>A guest account can&apos;t be signed in to again. If one ends while you write, copy the text on the page before you close it.</p>
      </>
    ),
  },
  {
    id: "your-profile",
    title: "Your profile",
    body: (
      <>
        <p>
          Your profile shows your name, where you work or study, your field, a few lines about you, and the work you did. People you share a project with can open
          it by clicking your name. They only see the work in projects you share.
        </p>
        <p>Open the menu with your name at the top of the page, and choose “Account settings” to change it. A new name also appears in the record of your projects.</p>
        <figure className="figure">
          <div className="flex flex-wrap gap-5" aria-hidden="true">
            {PEOPLE.map((id) => (
              <Avatar key={id} id={id} size={72} />
            ))}
          </div>
          <figcaption>Everyone has a disc of dots. It is drawn from the account itself, so it is always the same, and there is nothing to upload.</figcaption>
        </figure>
      </>
    ),
  },
  {
    id: "activity",
    title: "See who did what",
    body: (
      <p>
        The project&apos;s Activity page lists invites, edits, comments, reviews and decisions, newest first. Everyone on the project can read it, and nobody can
        change it. Writing is listed once every 15 minutes per section, but every single edit is kept. Times are in UTC.
      </p>
    ),
  },
  {
    id: "leave-or-close",
    title: "Leave a project or close your account",
    body: (
      <>
        <p>A student can leave a project under its Settings. What you wrote stays in the paper, with your name beside it in the record.</p>
        <p>
          To close your account, open “Account settings”. Your email address, profile and sign-in are erased, and your name becomes “Former member” where you
          worked with others. Older lines in a project&apos;s record can still hold your name or address. Projects that only you ever worked in are removed for good. If you supervise a project that others have worked in, delete it
          first. <Link href="/privacy#endings">What is erased and what stays</Link>
        </p>
      </>
    ),
  },
  {
    id: "keyboard-shortcuts",
    title: "Keyboard shortcuts",
    body: (
      <>
        <p>These work on the writing screen. On a Mac, use Command for Ctrl and Option for Alt.</p>
        <KeyTable />
      </>
    ),
  },
  {
    id: "problems",
    title: "Common problems",
    body: (
      <dl className="help-problems">
        {[
          ["I created a project, but I can’t write in it.", <>Whoever creates a project is its professor, and only students write. If you are the student, ask your professor to create the project and invite you.</>],
          ["The sign-in email doesn’t come.", <>Wait a few minutes and look in your spam folder. Then ask for a new one. Only so many emails can be sent in a short time, so don&apos;t press the button again and again.</>],
          ["The sign-in link doesn’t work.", <>It may have been used already, be too old, or have been opened in another browser than the one you asked from. Ask for a new link and open it in the same browser.</>],
          ["The invite is for a different address.", <>Sign out and sign in with the address it was sent to, or ask your professor to invite the one you use.</>],
          ["A project has gone from my list.", <>Its professor may have deleted it or taken you off it. Look under “Deleted projects” at the bottom of the list. The professor can restore it.</>],
          ["My PDF isn’t accepted.", <>It has to be a real PDF of at most 20 MB. Guests can&apos;t add files, and each account can store 100 files or 250 MB. Add the DOI or web address instead.</>],
          ["It says “Not saved”.", <>Keep the page open. The line beside it says why. If trying again doesn&apos;t help, “Set these edits aside” puts your words beside the last saved text, so you can copy them back in.</>],
          ["Words I typed are shown above the text.", <>Someone replaced or deleted the passage while you were writing in it, so your words had no place to go. Press “Copy words”, paste them where they belong, then press “Dismiss”.</>],
          ["“Improve” says that suggestions aren’t set up.", <>The person who runs this site hasn&apos;t switched them on. Everything else works without them.</>],
          ["I have reached today’s limit.", <>There is a daily limit on how much one account can add, far above what writing needs. Pasting very large texts many times can reach it. It starts again the next day.</>],
        ].map(([question, answer]) => (
          <div key={question as string}>
            <dt>{question}</dt>
            <dd>{answer}</dd>
          </div>
        ))}
        <div>
          <dt>Something else is wrong.</dt>
          <dd>
            Reload the page first: your saved work is safe. If it happens again, tell <Contact /> what you were doing and what you saw.
          </dd>
        </div>
      </dl>
    ),
  },
];

export const GROUPS = [
  { id: "students", title: "Students", topics: STUDENTS },
  { id: "professors", title: "Professors", topics: PROFESSORS },
  { id: "everyone", title: "Everyone", topics: EVERYONE },
];
