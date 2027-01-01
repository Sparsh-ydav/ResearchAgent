import type { Metadata } from "next";
import { Sheet } from "@/components/sheet";
import { Leaflet, PublicPage } from "@/components/site/public-page";
import { GROUPS } from "./topics";

export const metadata: Metadata = {
  title: "Help",
  description: "How to use ResearchMate: accept an invite, write and cite, work offline, comment, review, approve, and make a viva package.",
  alternates: { canonical: "/help" },
};

const WAYS = [
  ["#students", "Students", "Write, cite, and get a section approved"],
  ["#professors", "Professors", "Invite, review, and make the viva package"],
  ["#everyone", "Everyone", "Accounts, shortcuts and common problems"],
];

export default function HelpPage() {
  return (
    <PublicPage current="/help">
      <Sheet figure={2} title="Help">
        <nav aria-label="Parts of this page">
          <ul className="help-ways">
            {WAYS.map(([href, name, text]) => (
              <li key={href}>
                <a href={href}>
                  <strong>{name}</strong>
                  <span>{text}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </Sheet>
      {GROUPS.map(({ topics, ...group }) => (
        <Leaflet key={group.id} group={group} topics={topics} />
      ))}
    </PublicPage>
  );
}
