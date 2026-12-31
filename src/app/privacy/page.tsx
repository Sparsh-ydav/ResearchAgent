import type { Metadata } from "next";
import Link from "next/link";
import { publicEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Privacy", description: "What ResearchMate stores, who can see it, and what can't be deleted." };

const PARTS: [title: string, text: React.ReactNode[]][] = [
  ["What is stored", [
    "Your email address, your display name, and the addresses you invite.",
    "Everything in a project: the text, every edit with its author and time, saved versions, comments, sources and uploaded PDFs, review notes, requests for AI suggestions and their answers, and a log of who did what and when.",
    "When you last read each comment thread. Only you can see this.",
  ]],
  ["Who can see it", [
    "Only the people on a project can open it. Students never see another student's project.",
    "A project's professor can download all of it as a viva package, including the names and email addresses of its members.",
    "The person who runs this site can reach the database it is stored in.",
  ]],
  ["Where it goes", [
    "Supabase stores the accounts, text and files. The site's host serves the pages.",
    "If AI suggestions are turned on, the passage a student selects is sent to Google's Gemini when they press Improve. Nothing is sent otherwise.",
    "There are no adverts, analytics or trackers.",
  ]],
  ["What stays in your browser", [
    "A cookie that keeps you signed in. For a guest, that cookie is the only key to the account: clear it and the projects can't be opened again.",
    "Text you have typed that hasn't been saved yet, until it has been.",
  ]],
  ["What can't be deleted", [
    "A project's history is evidence for a viva, so edits, versions, comments, suggestions and the log can't be changed or deleted in the app, even by a professor. Don't put anything in a project that you may need to remove.",
  ]],
];

export default function PrivacyPage() {
  const contact = publicEnv.contactEmail();
  return (
    <div className="site min-h-screen">
      <header className="masthead">
        <Link href="/" className="flex min-h-11 items-center font-display text-2xl font-bold tracking-[-0.02em]">
          ResearchMate
        </Link>
      </header>
      <main id="main" className="px-(--edge) pb-20 pt-10">
        <h1 className="giant sheet-title">Privacy</h1>
        <div className="mt-12 max-w-[66ch] space-y-12">
          {PARTS.map(([title, text]) => (
            <section key={title} className="part">
              <h2 className="part-title">{title}</h2>
              <div className="space-y-4">
                {text.map((t, i) => (
                  <p key={i}>{t}</p>
                ))}
              </div>
            </section>
          ))}
          <section className="part">
            <h2 className="part-title">Questions and requests</h2>
            <p>
              To ask what is stored about you, or to have your name and email address removed, contact{" "}
              {contact ? (
                <a href={`mailto:${contact}`} className="font-bold underline decoration-2 underline-offset-4">
                  {contact}
                </a>
              ) : (
                "the person who runs this site"
              )}
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
