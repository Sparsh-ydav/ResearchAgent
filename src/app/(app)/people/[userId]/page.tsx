import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { ProfileFacts } from "../profile-facts";
import { WorkCounts } from "./work-counts";
import { YearFigure } from "./year-figure";
import { titleSize } from "@/components/sheet";
import { Avatar } from "@/components/site/avatar";
import { FigureImage } from "@/components/site/cursor-figure";
import { figureForId } from "@/components/site/figures";
import { CLOSED_NAME, yearOf, type Work } from "@/lib/profile";
import { memberName } from "@/lib/sections";
import { getUser, rows } from "@/lib/supabase/server";

type Params = { params: Promise<{ userId: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Null for strangers, exactly as for people who don't exist. */
const getPerson = cache(async (id: string) => {
  const { supabase } = await getUser();
  return rows(await supabase.from("users").select("id, display_name, email, affiliation, field, bio, website, orcid").eq("id", id).maybeSingle());
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { userId } = await params;
  const person = UUID.test(userId) ? await getPerson(userId) : null;
  return { title: person ? memberName(person) : "Profile" };
}

export default async function ProfilePage({ params }: Params) {
  const { userId } = await params;
  if (!UUID.test(userId)) notFound();
  const { supabase, user } = await getUser();
  if (!user) redirect(`/login?next=/people/${userId}`);

  const [person, workRow] = await Promise.all([getPerson(userId), supabase.rpc("profile_of", { p_user_id: userId })]);
  const work = rows(workRow) as Work | null;
  if (!person || !work) notFound();

  const isYou = person.id === user.id;
  const name = memberName(person);
  const closed = !isYou && !person.email && person.display_name === CLOSED_NAME;
  const empty = !person.affiliation && !person.field && !person.bio && !person.website && !person.orcid;

  return (
    <>
      <div className="sheet profile-sheet">
        <Avatar id={person.id} size={900} className="profile-disc" />
        {isYou && <p className="profile-you">This is you</p>}
        <h1 className="giant sheet-title profile-name" data-long={titleSize(name)} style={{ "--letters": Math.max(8, name.length) } as React.CSSProperties}>
          {name}
        </h1>
        <div className="sheet-work">
          <ProfileFacts person={{ ...person, name }} />
          {closed && <p>This person has closed their account. The work they did stays in your projects.</p>}
          {isYou && (
            <div className="profile-own">
              {empty && <p>Your profile only has your name so far. Add your field, where you work and a few words about your research.</p>}
              <p>People you share a project with can see this page. They only see the work you did in the projects they share with you.</p>
              <Link href="/account" className="btn-primary">
                Edit profile
              </Link>
            </div>
          )}
        </div>
      </div>

      <YearFigure year={yearOf(work.days, new Date())} isYou={isYou} name={name} />
      <WorkCounts work={work} />

      <section aria-labelledby="shared-heading" className="profile-projects">
        <h2 id="shared-heading" className="giant year-title">
          {isYou ? "Your projects" : "Working with you on"}
        </h2>
        {work.projects.length > 0 ? (
          <ul aria-label={isYou ? "Your projects" : "Projects you share"}>
            {work.projects.map((project) => (
              <li key={project.id} className="toc-row profile-project">
                <FigureImage {...figureForId(project.id)} size="small" />
                <h3 className="profile-project-title">
                  <Link href={`/projects/${project.id}`}>{project.title}</Link>
                </h3>
                <p className="font-bold capitalize">{project.role}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6">{isYou ? "You aren’t in a project yet." : `${name} has left the projects you worked on together.`}</p>
        )}
      </section>
    </>
  );
}
