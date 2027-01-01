import type { Metadata } from "next";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { getUser, rows } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { ProjectUnread, UnreadProjects } from "@/components/unread";
import { DeleteProject, EndPractice, LeaveProject } from "@/components/confirm-project";
import { PersonLink } from "@/components/person-link";
import { countUnread, everyRow } from "@/lib/comments";
import { applyView, nextStep, readView, timeLeft } from "@/lib/projects";
import { usualRole, type UsualRole } from "@/lib/usual-role";
import { memberName, progressSummary, waitingSummary } from "@/lib/sections";
import { FigureImage } from "@/components/site/cursor-figure";
import { figureForId } from "@/components/site/figures";
import { titleSize } from "@/components/sheet";
import { clip } from "@/lib/viva/text";
import { restoreProject } from "./actions";
import { ActionButton } from "./action-button";
import { FilterForm } from "./filter-form";
import { Notice } from "./notice";
import { SectionDots } from "./section-dots";

export const metadata: Metadata = { title: "Projects" };

/** With this many or fewer, a list is quicker to read than to search. */
const FEW = 6;

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const { supabase, user } = await getUser();
  if (!user) redirect("/login?next=/projects");

  // RLS limits every one of these to the reader's projects, so nothing has to be asked per project.
  const [projectRows, members, sections, { data: unread }, { data: waiting }, { data: deleted }] = await Promise.all([
    everyRow((from, to) => supabase.from("projects").select("id, title, deadline, created_at, updated_at, practice").order("id").range(from, to)),
    everyRow((from, to) =>
      supabase.from("project_members").select("project_id, user_id, role, joined_at, users(display_name, email)").order("project_id").order("joined_at").order("user_id").range(from, to),
    ),
    everyRow((from, to) =>
      supabase.from("sections").select("id, project_id, title, status, word_count, last_edited_at").order("project_id").order("position").order("id").range(from, to),
    ),
    supabase.rpc("unread_comments"),
    supabase.rpc("waiting_for_me"),
    supabase.rpc("deleted_projects"),
  ]);
  if (!projectRows || !members || !sections) return rows({ data: null, error: { message: "the projects could not be loaded" } });

  const projects = projectRows.flatMap((p) => {
    const me = members.find((m) => m.project_id === p.id && m.user_id === user.id);
    if (!me) return [];
    const others = members.filter((m) => m.project_id === p.id && m.user_id !== user.id).map((m) => ({ id: m.user_id, role: m.role, name: memberName(m.users) }));
    const own = sections.filter((s) => s.project_id === p.id);
    return {
      ...p,
      role: me.role,
      others,
      sections: own,
      people: others.map((o) => o.name),
      lastActivity: [me.joined_at, p.updated_at, ...own.flatMap((s) => s.last_edited_at ?? [])].map((t) => new Date(t).toISOString()).sort().at(-1)!,
    };
  });

  const view = readView(params);
  const long = projects.length > FEW;
  const shown = applyView(projects, long ? view : { q: "", show: "all", sort: "activity" });

  const justDeleted = deleted?.find((d) => d.project_id === params.deleted);
  const justRestored = projects.find((p) => p.id === params.restored);

  return (
    <div className="sheet grow">
      {projects.length === 0 && <FigureImage kind={6} size="large" className="sheet-figure" />}
      {justDeleted && (
        <Notice key={justDeleted.project_id}>
          <p>
            Deleted “{justDeleted.title}”. Nothing was destroyed.
          </p>
          <ActionButton action={restoreProject.bind(null, justDeleted.project_id)} label={`Undo: restore ${justDeleted.title}`} pendingText="Restoring…">
            Undo
          </ActionButton>
        </Notice>
      )}
      {justRestored && (
        <Notice key={`${justRestored.id} back`}>
          <p>Restored “{justRestored.title}”. Invites that hadn&apos;t been used stay cancelled, so send new ones if you need them.</p>
        </Notice>
      )}
      {params.left && (
        <Notice>
          <p>You left the project. What you wrote stays in it.</p>
        </Notice>
      )}

      {params.practice === "ended" && (
        <Notice>
          <p>Your practice project is gone.</p>
        </Notice>
      )}

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
        <h1 className="giant sheet-title">Your projects</h1>
        {/* Creating a project makes someone its professor, so it isn't what a student came for. */}
        <Link href="/projects/new" className={`${usualRole(user) === "student" ? "btn-outline" : "btn-primary"} min-h-14 px-7 text-xl`}>
          New project
        </Link>
      </div>

      {projects.length === 0 && <FirstTime guest={!!user.is_anonymous} role={usualRole(user)} />}

      {long && (
        <FilterForm
          label="Find a project"
          hint="Title or person"
          values={{ q: view.q, show: view.show, sort: view.sort }}
          choices={[
            {
              name: "show",
              label: "Show",
              options: [
                { value: "all", label: "All" },
                { value: "supervising", label: "Supervising" },
                { value: "writing", label: "Writing" },
              ],
            },
            {
              name: "sort",
              label: "Sort by",
              options: [
                { value: "activity", label: "Last activity" },
                { value: "deadline", label: "Deadline" },
              ],
            },
          ]}
          found={shown.length === projects.length ? `${projects.length} projects` : `${shown.length} of ${projects.length} projects`}
        />
      )}

      {long && shown.length === 0 && (
        <p className="mt-10 text-xl">
          No project matches.{" "}
          <Link href="/projects" className="btn-secondary">
            Show all projects
          </Link>
        </p>
      )}

      {shown.length > 0 && (
        <UnreadProjects projectIds={shown.map((p) => p.id)} initial={countUnread(unread ?? [], "project_id")}>
          <ul className={long ? "mt-6" : "mt-12"} aria-label="Projects">
            {shown.map((p) => {
              const student = p.others.some((o) => o.role === "student");
              const step = nextStep({ id: p.id, role: p.role, sections: p.sections, hasStudent: student }, waiting ?? []);
              const summary = waitingSummary(waiting ?? [], p.id);
              const done = p.sections.length > 0 && p.sections.every((s) => s.status === "approved");
              const left = p.deadline && !done ? timeLeft(p.deadline) : null;
              return (
                <li key={p.id} className="project-row">
                  <Link href={`/projects/${p.id}`} tabIndex={-1} aria-hidden="true" className="project-figure">
                    <FigureImage {...figureForId(p.id)} size="small" />
                  </Link>
                  <div className="min-w-0">
                    <h2 id={`p-${p.id}`} className="project-name" data-long={titleSize(p.title)}>
                      <Link href={`/projects/${p.id}`}>{p.title}</Link>
                    </h2>
                    <div className="project-people">
                      <span>{p.role === "professor" ? "You supervise" : "You write"}</span>
                      {p.others.length > 0 ? p.others.map((o) => <PersonLink key={o.id} id={o.id} name={o.name} />) : <span>{p.role === "professor" ? "No student yet" : ""}</span>}
                    </div>
                    <div className="project-progress">
                      <SectionDots sections={p.sections} />
                      <span>{progressSummary(p.sections)}</span>
                    </div>
                  </div>
                  <div className="project-side">
                    <p>
                      {p.deadline ? (
                        <>
                          {left && <strong className={`project-left ${left.overdue ? "project-overdue" : ""}`}>{left.label}</strong>}
                          Due {formatDate(p.deadline)}
                        </>
                      ) : (
                        "No deadline"
                      )}
                    </p>
                    <p className="project-waiting">
                      <ProjectUnread projectId={p.id} />
                      {summary && <strong>{summary}</strong>}
                    </p>
                    <Link href={step.href} className="btn-outline project-step max-w-full whitespace-normal! py-2 leading-tight [overflow-wrap:anywhere]" aria-describedby={`p-${p.id}`}>
                      {step.verb}
                      {step.what && `: ${clip(step.what, 48)}`}
                    </Link>
                    <div className="flex flex-wrap gap-x-6 text-base">
                      <Link href={`/projects/${p.id}/settings`} prefetch={false} className="btn-secondary" aria-describedby={`p-${p.id}`}>
                        Settings
                      </Link>
                      {p.role === "professor" ? (
                        <DeleteProject projectId={p.id} title={p.title} student={p.others.length > 0} label={`Delete ${p.title}`} />
                      ) : p.practice ? (
                        <EndPractice projectId={p.id} title={p.title} label={`Delete ${p.title}`} />
                      ) : (
                        <LeaveProject projectId={p.id} title={p.title} userId={user.id} label={`Leave ${p.title}`} />
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </UnreadProjects>
      )}

      {!!deleted?.length && (
        <p className="mt-10">
          <Link href="/projects/deleted" className="btn-secondary">
            Deleted projects ({deleted.length})
          </Link>
        </p>
      )}
    </div>
  );
}

function FirstTime({ guest, role }: { guest: boolean; role: UsualRole | null }) {
  const supervising = (
    <section key="professor" aria-labelledby="supervising-heading">
      <h2 id="supervising-heading" className="part-title">
        {role === "professor" ? "How it works" : "If you supervise"}
      </h2>
      <ol>
        <li>Create a project. It starts with the usual sections of a paper.</li>
        <li>Invite your student by email.</li>
        <li>Read along as they write, comment on their words, and approve each section.</li>
      </ol>
    </section>
  );
  const writing = (
    <section key="student" aria-labelledby="writing-heading">
      <h2 id="writing-heading" className="part-title">
        {role === "student" ? "How it works" : "If you are the student"}
      </h2>
      <ol>
        <li>Ask your professor to create the project and invite you.</li>
        <li>{guest ? "Sign in with the email address they invited, then open the link they send you." : "Open the link they send you. It works only for the email address they invited."}</li>
        <li>The project appears here, ready to write in.</li>
      </ol>
      <p className="mt-4">No invite yet? Try everything in a project of your own.</p>
      <Link href="/practice" className={`${role === "student" ? "btn-primary" : "btn-outline"} mt-4`}>
        Open a practice project
      </Link>
    </section>
  );
  return (
    <div className="first-time">
      <p className="font-display text-3xl leading-tight">{role === "student" ? "Waiting for your professor’s invite." : "Nothing here to defend yet."}</p>
      <div className="first-time-ways">{role === "student" ? [writing, supervising] : [supervising, writing]}</div>
    </div>
  );
}
