import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUser, rows } from "@/lib/supabase/server";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { formatDate } from "@/lib/format";
import { SettingsForm } from "./settings-form";
import { CancelInvite } from "./cancel-invite";
import { InviteForm } from "./invite-form";
import { PaperProgress } from "./paper-progress";
import { FigureImage } from "@/components/site/cursor-figure";
import { figureForId } from "@/components/site/figures";
import { titleSize } from "@/components/sheet";
import { countUnread } from "@/lib/comments";
import { memberName, suggestionsWaiting } from "@/lib/sections";

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Project" };
  const { supabase } = await getUser();
  const { data } = await supabase.from("projects").select("title").eq("id", id).maybeSingle();
  return { title: data?.title ?? "Project" };
}

function inviteStatus(i: { accepted_at: string | null; cancelled_at: string | null; expires_at: string }) {
  if (i.cancelled_at) return "Cancelled";
  if (i.accepted_at) return "Accepted";
  if (new Date(i.expires_at) <= new Date()) return "Expired";
  return `Pending until ${formatDate(i.expires_at)}`;
}

export default async function ProjectPage({ params }: Params) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  // RLS returns nothing for non-members, so they get the same 404 as a missing project.
  const [projectRow, memberRows, sectionRows, { data: unread }, { data: waiting }] = await Promise.all([
    supabase.from("projects").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("project_members")
      .select("role, joined_at, user_id, users(display_name, email)")
      .eq("project_id", id)
      .order("joined_at"),
    supabase
      .from("sections")
      .select("id, title, status, word_count, last_edited_at, last_edited_by")
      .eq("project_id", id)
      .order("position"),
    supabase.rpc("unread_comments"),
    supabase.rpc("waiting_for_me"),
  ]);
  const project = rows(projectRow);
  if (!project) notFound();
  const members = rows(memberRows);
  const sections = rows(sectionRows);

  const myRole = members?.find((m) => m.user_id === user.id)?.role;
  const isProfessor = myRole === "professor";
  const sourcesWaiting = waiting?.find((w) => w.project_id === id && w.kind === "source")?.waiting ?? 0;

  const invites = isProfessor
    ? rows(
        await supabase
          .from("invites")
          .select("id, email, created_at, expires_at, accepted_at, cancelled_at")
          .eq("project_id", id)
          .order("created_at", { ascending: false }),
      )
    : null;

  return (
    <>
      <div className="sheet">
        {/* Each project has its own figure, drawn from its id. */}
        <FigureImage {...figureForId(id)} size="large" className="sheet-figure" />
        <p className="mb-5 w-fit bg-ground pr-3 font-bold">You are the {myRole}</p>
        <h1 className="giant sheet-title" data-long={titleSize(project.title)}>
          {project.title}
        </h1>
        <div className="sheet-work">
          {project.description && <p className="mb-6 max-w-[56ch] whitespace-pre-line text-xl leading-normal">{project.description}</p>}
          <dl className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
            <div>
              <dt>Deadline</dt>
              <dd className="font-display text-3xl font-bold tracking-[-0.03em]">
                {project.deadline ? formatDate(project.deadline) : "None set"}
              </dd>
            </div>
            <div>
              <dt>Citation style</dt>
              <dd className="font-display text-3xl font-bold tracking-[-0.03em]">{CITATION_STYLE_LABELS[project.citation_style]}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="grow bg-stock px-(--edge) py-14">
        <section aria-labelledby="paper-heading" className="part mb-14">
          <div className="flex flex-wrap items-baseline justify-between gap-x-8">
            <h2 id="paper-heading" className="part-title">
              Paper
            </h2>
            <Link href={`/projects/${id}/sources`} className="btn-secondary">
              Sources{sourcesWaiting > 0 && ` (${sourcesWaiting} waiting)`}
            </Link>
          </div>
          {sections ? (
            <PaperProgress
              projectId={id}
              initial={sections}
              initialUnread={countUnread(unread ?? [], "section_id")}
              initialWaiting={suggestionsWaiting(waiting ?? [])}
              members={(members ?? []).map((m) => ({ user_id: m.user_id, name: memberName(m.users) }))}
              userId={user.id}
            />
          ) : (
            <p role="alert" className="font-bold text-red-800">
              We couldn&apos;t load the sections. Refresh to try again.
            </p>
          )}
        </section>

        <div className="grid grid-cols-1 items-start gap-x-16 gap-y-14 lg:grid-cols-[1.35fr_1fr]">
          <div className="grid min-w-0 grid-cols-1 gap-14">
            <section aria-labelledby="members-heading" className="part">
              <h2 id="members-heading" className="part-title">
                Members
              </h2>
              <ul className="space-y-4" data-testid="members">
                {members?.map((m) => (
                  <li key={m.user_id} className="flex flex-wrap items-baseline justify-between gap-x-6">
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <strong>{m.users?.display_name || m.users?.email}</strong>{" "}
                      <span className="block text-base">{m.users?.email ?? "guest, no email"}</span>
                    </span>
                    <span className="capitalize">{m.role}</span>
                  </li>
                ))}
              </ul>
            </section>

            {isProfessor && (
              <section aria-labelledby="invite-heading" className="part">
                <h2 id="invite-heading" className="part-title">
                  Invite a student
                </h2>
                <InviteForm projectId={id} />

                {invites && invites.length > 0 && (
                  <div className="mt-9 overflow-x-auto">
                  <table className="w-full border-y-[3px] border-ink text-left text-base">
                    <caption className="sr-only">Invites sent for this project</caption>
                    <thead className="border-b-2 border-ink">
                      <tr>
                        <th scope="col" className="py-2 pr-6 font-bold">Email</th>
                        <th scope="col" className="py-2 pr-6 font-bold max-sm:hidden">Sent</th>
                        <th scope="col" className="py-2 font-bold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invites.map((i) => (
                        <tr key={i.id}>
                          <td className="min-w-32 py-2.5 pr-6 [overflow-wrap:anywhere]">{i.email}</td>
                          <td className="whitespace-nowrap py-2.5 pr-6 max-sm:hidden">{formatDate(i.created_at)}</td>
                          <td className="py-2.5">
                            {inviteStatus(i)}
                            {inviteStatus(i).startsWith("Pending") && (
                              <span className="block">
                                <CancelInvite projectId={id} inviteId={i.id} email={i.email} />
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                )}
              </section>
            )}
          </div>

          {isProfessor && (
            <div className="grid min-w-0 grid-cols-1 gap-14">
              <section aria-labelledby="viva-heading" className="part">
                <h2 id="viva-heading" className="part-title">
                  Viva package
                </h2>
                <p className="mb-4">The paper with its full record: versions, comments, AI suggestions and sources, to prepare the viva voce.</p>
                <Link href={`/projects/${id}/viva`} className="btn-outline">
                  Open the viva package
                </Link>
              </section>

              <section aria-labelledby="settings-heading" className="part">
                <h2 id="settings-heading" className="part-title">
                  Project settings
                </h2>
                <SettingsForm
                  projectId={id}
                  defaults={{
                    title: project.title,
                    description: project.description,
                    deadline: project.deadline,
                    citation_style: project.citation_style,
                  }}
                />
              </section>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
