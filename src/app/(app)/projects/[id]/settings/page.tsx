import type { Metadata } from "next";
import { DeleteProject, EndPractice, LeaveProject, RemoveMember } from "@/components/confirm-project";
import { PersonLink } from "@/components/person-link";
import { formatDate } from "@/lib/format";
import { memberContact } from "@/lib/practice";
import { memberName } from "@/lib/sections";
import { rows } from "@/lib/supabase/server";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { Notice } from "../../notice";
import { InviteForm } from "../invite-form";
import { InviteList } from "../invite-list";
import { LiveRefresh } from "../live-refresh";
import { openProject } from "../open-project";
import { ProjectHead } from "../project-head";
import { SettingsForm } from "../settings-form";

export const metadata: Metadata = { title: "Project settings" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ removed?: string }> };

export default async function SettingsPage({ params, searchParams }: Props) {
  const open = await openProject(params);
  const { supabase, user, project, members, isProfessor } = open;
  const { removed } = await searchParams;
  const gone = removed && /^[0-9a-f-]{36}$/i.test(removed) && !members.some((m) => m.id === removed) ? removed : null;

  const [inviteRows, former] = await Promise.all([
    isProfessor
      ? supabase.from("invites").select("id, email, created_at, expires_at, accepted_at, cancelled_at").eq("project_id", project.id).order("created_at", { ascending: false })
      : { data: null, error: null },
    gone ? supabase.from("users").select("display_name, email").eq("id", gone).maybeSingle() : null,
  ]);
  const invites = rows(inviteRows);
  const professor = members.find((m) => m.role === "professor");

  return (
    <>
      <LiveRefresh projectId={project.id} on={[]} />
      <ProjectHead open={open} current="settings" title="Settings">
        {!isProfessor && <p className="mt-2 max-w-[48ch]">{project.practice ? "In a real project, only the professor can change these." : `Only ${professor?.name ?? "your professor"} can change the details and who is on the project.`}</p>}
      </ProjectHead>

      <div className="grow bg-stock px-(--edge) pb-28 pt-16">
        {former?.data && (
          <Notice key={gone}>
            <p>{memberName(former.data)} is no longer on this project. What they wrote stays in it.</p>
          </Notice>
        )}
        <div className="settings">
          <section aria-labelledby="settings-heading" className="part">
            <h2 id="settings-heading" className="part-title">
              Details
            </h2>
            {isProfessor ? (
              <SettingsForm
                projectId={project.id}
                defaults={{ title: project.title, description: project.description, deadline: project.deadline, citation_style: project.citation_style }}
              />
            ) : (
              <dl className="settings-facts">
                <dt>Title</dt>
                <dd>{project.title}</dd>
                <dt>Description</dt>
                <dd className="whitespace-pre-line">{project.description || "None"}</dd>
                <dt>Deadline</dt>
                <dd>{project.deadline ? formatDate(project.deadline) : "None set"}</dd>
                <dt>Citation style</dt>
                <dd>{CITATION_STYLE_LABELS[project.citation_style]}</dd>
              </dl>
            )}
          </section>

          <div className="grid min-w-0 grid-cols-1 content-start gap-[72px]">
            <section aria-labelledby="members-heading" className="part">
              <h2 id="members-heading" className="part-title">
                Members
              </h2>
              <ul data-testid="members">
                {members.map((m) => (
                  <li key={m.id} className="settings-member">
                    <span className="min-w-0">
                      <PersonLink id={m.id} name={m.name} className="font-bold" />
                      <span className="block text-base [overflow-wrap:anywhere]">
                        <span className="capitalize">{m.role}</span>, {memberContact(m)}, since {formatDate(m.joined_at)}
                      </span>
                    </span>
                    {isProfessor && m.role === "student" && <RemoveMember projectId={project.id} userId={m.id} name={m.name} />}
                  </li>
                ))}
              </ul>
            </section>

            {isProfessor && (
              <section aria-labelledby="invite-heading" className="part">
                <h2 id="invite-heading" className="part-title">
                  Invite a student
                </h2>
                <InviteForm projectId={project.id} />
                <InviteList projectId={project.id} invites={invites} />
              </section>
            )}
          </div>

          <section aria-labelledby="end-heading" className="part settings-end">
            <h2 id="end-heading" className="part-title">
              {isProfessor ? "Delete this project" : project.practice ? "Delete this practice project" : "Leave this project"}
            </h2>
            {isProfessor ? (
              <>
                <p className="mb-5 max-w-[60ch]">It disappears for everyone on it, but nothing is destroyed: you can restore it at any time from your deleted projects.</p>
                <DeleteProject projectId={project.id} title={project.title} student={members.length > 1} className="btn-outline" />
              </>
            ) : project.practice ? (
              <>
                <p className="mb-5 max-w-[60ch]">It is yours alone, so it goes for good, with everything you wrote in it.</p>
                <EndPractice projectId={project.id} title={project.title} className="btn-outline" />
              </>
            ) : (
              <>
                <p className="mb-5 max-w-[60ch]">You lose access to the paper. What you wrote stays in it, with your name beside it in the record.</p>
                <LeaveProject projectId={project.id} title={project.title} userId={user.id} className="btn-outline" />
              </>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
