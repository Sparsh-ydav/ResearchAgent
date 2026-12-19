import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { formatDate, formatDateTime } from "@/lib/format";
import { SettingsForm } from "./settings-form";
import { InviteForm } from "./invite-form";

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

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm font-medium capitalize text-slate-700">You are the {myRole}</p>
        <h1 className="mt-1 text-3xl font-bold">{project.title}</h1>
        {project.description && <p className="mt-3 max-w-3xl whitespace-pre-line text-slate-800">{project.description}</p>}
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div>
            <dt className="inline font-medium">Deadline: </dt>
            <dd className="inline">{project.deadline ? formatDate(project.deadline) : "None set"}</dd>
          </div>
          <div>
            <dt className="inline font-medium">Citation style: </dt>
            <dd className="inline">{CITATION_STYLE_LABELS[project.citation_style]}</dd>
          </div>
        </dl>
      </div>

      <section aria-labelledby="members-heading" className="card">
        <h2 id="members-heading" className="text-lg font-semibold">
          Members
        </h2>
        <ul className="mt-3 divide-y divide-slate-200" data-testid="members">
          {members?.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-medium">{m.users?.display_name || m.users?.email}</span>{" "}
                <span className="text-sm text-slate-700">{m.users?.email ?? "guest, no email"}</span>
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-sm capitalize text-slate-800">{m.role}</span>
            </li>
          ))}
        </ul>
      </section>

      {isProfessor && (
        <>
          <section aria-labelledby="invite-heading" className="card">
            <h2 id="invite-heading" className="text-lg font-semibold">
              Invite a student
            </h2>
            <div className="mt-4">
              <InviteForm projectId={id} />
            </div>

            {invites && invites.length > 0 && (
              <table className="mt-6 w-full text-left text-sm">
                <caption className="sr-only">Invites sent for this project</caption>
                <thead>
                  <tr className="border-b border-slate-300">
                    <th scope="col" className="py-2 font-semibold">Email</th>
                    <th scope="col" className="py-2 font-semibold">Sent</th>
                    <th scope="col" className="py-2 font-semibold">Expires</th>
                    <th scope="col" className="py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {invites.map((i) => (
                    <tr key={i.id} className="border-b border-slate-200">
                      <td className="py-2">{i.email}</td>
                      <td className="py-2">{formatDateTime(i.created_at)}</td>
                      <td className="py-2">{formatDateTime(i.expires_at)}</td>
                      <td className="py-2">{inviteStatus(i)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section aria-labelledby="settings-heading" className="card">
            <h2 id="settings-heading" className="text-lg font-semibold">
              Project settings
            </h2>
            <div className="mt-4">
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
        </>
      )}
    </div>
  );
}
