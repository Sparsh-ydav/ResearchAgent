import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { formatDate, formatDateTime } from "@/lib/format";
import { SettingsForm } from "./settings-form";
import { InviteForm } from "./invite-form";
import { Mark, MarkWall, markForId, paletteVars } from "@/components/superui/proof-marks";

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Project" };
  const { supabase } = await getUser();
  const { data } = await supabase.from("projects").select("title").eq("id", id).maybeSingle();
  return { title: data?.title ?? "Project" };
}

function inviteStatus(i: { accepted_at: string | null; expires_at: string }) {
  if (i.accepted_at) return "Accepted";
  if (new Date(i.expires_at) <= new Date()) return "Expired";
  return "Pending";
}

export default async function ProjectPage({ params }: Params) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  // RLS returns nothing for non-members, so they get the same 404 as a missing project.
  const { data: project } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
  if (!project) notFound();

  const { data: members } = await supabase
    .from("project_members")
    .select("role, joined_at, user_id, users(display_name, email)")
    .eq("project_id", id)
    .order("joined_at");

  const myRole = members?.find((m) => m.user_id === user.id)?.role;
  const isProfessor = myRole === "professor";

  const { data: invites } = isProfessor
    ? await supabase
        .from("invites")
        .select("id, email, created_at, expires_at, accepted_at")
        .eq("project_id", id)
        .order("created_at", { ascending: false })
    : { data: null };

  // Each project keeps its own mark and inks everywhere it appears.
  const mark = markForId(id);
  const size =
    project.title.length <= 28
      ? "text-[11vw] lg:text-[calc(var(--u)*8)]"
      : project.title.length <= 70
        ? "text-[9vw] lg:text-[calc(var(--u)*5.4)]"
        : "text-[7vw] lg:text-[calc(var(--u)*3.4)]";

  return (
    <div className="su grow" style={paletteVars(mark)}>
      <div className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10" aria-hidden="true">
          <MarkWall name={mark} cell={150} variant="tone" />
        </div>
        <div className="px-4 pb-10 pt-8 lg:min-h-[calc(var(--u)*25)] lg:px-8 lg:pb-14 lg:pt-10">
          <p className="inline-block bg-ink px-3 py-1.5 text-base font-bold text-stock">You are the {myRole}</p>
          <h1 className={`su-giant relative z-10 mt-5 max-w-[94%] leading-[0.94] [overflow-wrap:anywhere] lg:max-w-[calc(var(--u)*74)] ${size}`}>
            {project.title}
          </h1>
          {project.description && (
            <p className="relative z-10 mt-6 max-w-[62ch] whitespace-pre-line bg-stock px-5 py-4 text-lg">{project.description}</p>
          )}
        </div>
        <div
          className="su-pen su-outlined absolute right-[calc(var(--u)*1)] top-6 text-a max-lg:hidden lg:w-[calc(var(--u)*22)]"
          aria-hidden="true"
        >
          <Mark name={mark} className="rotate-[4deg]" />
        </div>
      </div>

      <dl className="relative z-10 grid text-ink sm:grid-cols-2">
        <div className="bg-a px-4 py-5 lg:px-8">
          <dt className="text-base font-bold">Deadline</dt>
          <dd className="su-giant mt-1 text-3xl lg:text-4xl">{project.deadline ? formatDate(project.deadline) : "None set"}</dd>
        </div>
        <div className="bg-b px-4 py-5 lg:px-8">
          <dt className="text-base font-bold">Citation style</dt>
          <dd className="su-giant mt-1 text-3xl lg:text-4xl">{CITATION_STYLE_LABELS[project.citation_style]}</dd>
        </div>
      </dl>

      <div className="grid grid-cols-1 items-start gap-6 px-4 py-8 lg:grid-cols-[1.35fr_1fr] lg:px-8 lg:py-10">
        <div className="grid min-w-0 grid-cols-1 gap-6">
          <section aria-labelledby="members-heading" className="card su-ear">
            <h2 id="members-heading" className="su-giant text-3xl">
              Members
            </h2>
            <ul className="mt-4" data-testid="members">
              {members?.map((m) => (
                <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-ink py-3">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="text-lg font-bold">{m.users?.display_name || m.users?.email}</span>{" "}
                    <span className="block text-base">{m.users?.email ?? "guest, no email"}</span>
                  </span>
                  <span className={`px-3 py-1 text-base font-bold capitalize ${m.role === "professor" ? "bg-a" : "bg-b"}`}>
                    {m.role}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {isProfessor && (
            <section aria-labelledby="invite-heading" className="card">
              <h2 id="invite-heading" className="su-giant text-3xl">
                Invite a student
              </h2>
              <div className="mt-5">
                <InviteForm projectId={id} />
              </div>

              {invites && invites.length > 0 && (
                <div className="mt-8 overflow-x-auto" tabIndex={0} role="group" aria-label="Invites sent">
                  <table className="w-full min-w-[640px] text-left text-base">
                    <caption className="sr-only">Invites sent for this project</caption>
                    <thead>
                      <tr className="bg-ink text-stock">
                        <th scope="col" className="px-3 py-2 font-bold">Email</th>
                        <th scope="col" className="px-3 py-2 font-bold">Sent</th>
                        <th scope="col" className="px-3 py-2 font-bold">Expires</th>
                        <th scope="col" className="px-3 py-2 font-bold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invites.map((i) => {
                        const status = inviteStatus(i);
                        return (
                          <tr key={i.id} className="border-b-2 border-ink">
                            <td className="px-3 py-3">{i.email}</td>
                            <td className="px-3 py-3">{formatDateTime(i.created_at)}</td>
                            <td className="px-3 py-3">{formatDateTime(i.expires_at)}</td>
                            <td className="px-3 py-3">
                              <span className={`px-2 py-1 font-bold ${status === "Accepted" ? "bg-b" : status === "Pending" ? "bg-a" : "bg-ink/10"}`}>
                                {status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>

        {isProfessor && (
          <section aria-labelledby="settings-heading" className="card min-w-0">
            <h2 id="settings-heading" className="su-giant text-3xl">
              Project settings
            </h2>
            <div className="mt-5">
              <SettingsForm
                projectId={id}
                defaults={{
                  title: project.title,
                  description: project.description,
                  deadline: project.deadline,
                  citation_style: project.citation_style,
                }}
              />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
