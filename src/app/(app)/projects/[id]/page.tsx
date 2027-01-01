import type { Metadata } from "next";
import Link from "@/components/link";
import { getUser, rows } from "@/lib/supabase/server";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { formatDate } from "@/lib/format";
import { InviteForm } from "./invite-form";
import { InviteList } from "./invite-list";
import { openProject } from "./open-project";
import { PaperProgress } from "./paper-progress";
import { PersonLink } from "@/components/person-link";
import { ProjectNav } from "@/components/project-nav";
import { FigureImage } from "@/components/site/cursor-figure";
import { figureForId } from "@/components/site/figures";
import { titleSize } from "@/components/sheet";
import { countUnread } from "@/lib/comments";
import { memberContact } from "@/lib/practice";
import { nextStep, timeLeft } from "@/lib/projects";
import { suggestionsWaiting } from "@/lib/sections";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const { supabase } = await getUser();
  const { data } = await supabase.from("projects").select("title").eq("id", id).maybeSingle();
  return { title: data?.title ?? "Project" };
}

export default async function ProjectPage({ params }: Params) {
  const { supabase, user, project, members, role, isProfessor, waiting, sourcesWaiting } = await openProject(params);
  const id = project.id;
  const alone = !members.some((m) => m.role === "student");

  const [sectionRows, { data: unread }, inviteRows] = await Promise.all([
    supabase.from("sections").select("id, title, status, word_count, word_goal, last_edited_at, last_edited_by").eq("project_id", id).order("position"),
    supabase.rpc("unread_comments"),
    isProfessor && alone
      ? supabase.from("invites").select("id, email, created_at, expires_at, accepted_at, cancelled_at").eq("project_id", id).order("created_at", { ascending: false })
      : { data: null, error: null },
  ]);
  const sections = rows(sectionRows) ?? [];
  const invites = rows(inviteRows);

  const step = nextStep({ id, role, sections, hasStudent: !alone }, waiting);
  const done = sections.length > 0 && sections.every((s) => s.status === "approved");
  const left = project.deadline && !done ? timeLeft(project.deadline) : null;

  return (
    <>
      <ProjectNav projectId={id} isProfessor={isProfessor} current="paper" sourcesWaiting={sourcesWaiting} />
      <div className="sheet project-top">
        {/* Each project has its own figure, drawn from its id. */}
        <FigureImage {...figureForId(id)} size="large" className="sheet-figure" />
        <p className="mb-4 w-fit bg-ground pr-3 font-bold">You are the {role}</p>
        <h1 className="giant sheet-title" data-long={titleSize(project.title)}>
          {project.title}
        </h1>
        <div className="project-top-work">
          {project.practice && (
            <p className="practice-note">
              <strong>This is a practice project.</strong> Write, cite and comment as you would in a real one. The professor is made up, so nobody reads it or
              answers. For a real project, your professor invites you by email.
            </p>
          )}
          {project.description && <p className="mb-5 max-w-[60ch] whitespace-pre-line [overflow-wrap:anywhere]">{project.description}</p>}
          <p className="project-facts">
            <span>
              {project.deadline ? (
                <>
                  Due {formatDate(project.deadline)}
                  {left && (
                    <>
                      , <strong className={left.overdue ? "project-overdue" : ""}>{left.label.charAt(0).toLowerCase() + left.label.slice(1)}</strong>
                    </>
                  )}
                </>
              ) : (
                "No deadline"
              )}
            </span>
            <span>{CITATION_STYLE_LABELS[project.citation_style]}</span>
          </p>
          {step.href !== `/projects/${id}` && (
            <p className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link href={step.href} className="btn-primary" aria-describedby={step.what && "step-what"}>
                {step.verb}
              </Link>
              {step.what && (
                <span id="step-what" className="min-w-0 font-display text-2xl font-bold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere]">
                  {step.what}
                </span>
              )}
            </p>
          )}
        </div>
      </div>

      <div className="grow bg-stock px-(--edge) pb-20 pt-12">
        {isProfessor && alone && (
          <section aria-labelledby="invite-heading" className="part mb-14">
            <h2 id="invite-heading" className="part-title">
              Invite your student
            </h2>
            <div className="project-invite">
              <p className="max-w-[44ch]">Only a student can write in the paper. You read along, comment, and approve each section.</p>
              <div className="min-w-0">
                <InviteForm projectId={id} />
                <InviteList projectId={id} invites={invites} />
              </div>
            </div>
          </section>
        )}

        <section aria-labelledby="paper-heading" className="part mb-14">
          <h2 id="paper-heading" className="part-title mb-2!">
            Paper
          </h2>
          <PaperProgress
            projectId={id}
            initial={sections}
            initialUnread={countUnread(unread ?? [], "section_id")}
            initialWaiting={suggestionsWaiting(waiting)}
            members={members.map((m) => ({ user_id: m.id, name: m.name }))}
            userId={user.id}
          />
        </section>

        <section aria-labelledby="members-heading" className="part">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6">
            <h2 id="members-heading" className="part-title mb-2!">
              Members
            </h2>
            {isProfessor && !alone && (
              <Link href={`/projects/${id}/settings`} className="btn-secondary">
                Invite or remove people
              </Link>
            )}
          </div>
          <ul className="member-list" data-testid="members">
            {members.map((m) => (
              <li key={m.id}>
                <PersonLink id={m.id} name={m.name} className="font-bold" />
                <span className="text-base">
                  <span className="capitalize">{m.role}</span>, {memberContact(m)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
