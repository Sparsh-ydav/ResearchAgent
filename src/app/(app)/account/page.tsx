import type { Metadata } from "next";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { CloseAccount } from "./close-account";
import { ProfileForm } from "./profile-form";
import { RoleForm } from "./role-form";
import { Avatar } from "@/components/site/avatar";
import { getUser, rows } from "@/lib/supabase/server";
import { usualRole } from "@/lib/usual-role";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login?next=/account");

  const [personRow, teachingRow] = await Promise.all([
    supabase.from("users").select("display_name, email, affiliation, field, bio, website, orcid").eq("id", user.id).maybeSingle(),
    supabase.from("project_members").select("projects(id, title)").eq("user_id", user.id).eq("role", "professor"),
  ]);
  const person = rows(personRow);
  const email = user.email || null;
  const teaching = rows(teachingRow)?.flatMap(({ projects }) => projects ?? []) ?? [];
  // Students who have left count too. Those projects are caught when the account is closed.
  const others = rows(await supabase.from("project_members").select("project_id").in("project_id", teaching.map((p) => p.id)).neq("user_id", user.id));
  const inTheWay = teaching.filter((p) => others?.some((other) => other.project_id === p.id));

  return (
    <>
      <div className="sheet account-sheet">
        <Avatar id={user.id} size={900} className="profile-disc" />
        <h1 className="giant sheet-title">Your account</h1>
        <div className="sheet-work">
          {email ? (
            <>
              <p className="max-w-[48ch]">Your name and profile are shown to the people you share a project with, and to nobody else.</p>
              <Link href={`/people/${user.id}`} className="btn-secondary mt-2">
                See your profile
              </Link>
            </>
          ) : (
            <>
              <p className="max-w-[52ch]">
                <strong>You are using a guest account.</strong> It lives in this browser only. If you clear your cookies or change browser, nobody can open it
                again, and your projects are lost. Guests can&apos;t accept invites or ask for suggestions.
              </p>
              <p className="mt-4 max-w-[52ch]">Add your email address to keep what you have made and open it anywhere.</p>
              <Link href="/login" className="btn-primary mt-6">
                Keep my work
              </Link>
            </>
          )}
        </div>
      </div>

      <div className="account-work">
        <section aria-labelledby="profile-heading" className="part">
          <h2 id="profile-heading" className="part-title">
            Your profile
          </h2>
          <ProfileForm
            id={user.id}
            saved={{
              name: person?.display_name ?? "",
              email,
              affiliation: person?.affiliation ?? "",
              field: person?.field ?? "",
              bio: person?.bio ?? "",
              website: person?.website ?? "",
              orcid: person?.orcid ?? "",
            }}
          />
        </section>

        <section aria-labelledby="role-heading" className="part">
          <h2 id="role-heading" className="part-title">
            Student or professor
          </h2>
          <RoleForm role={usualRole(user)} />
        </section>

        {email && (
          <section aria-labelledby="signin-heading" className="part">
            <h2 id="signin-heading" className="part-title">
              Signing in
            </h2>
            <div className="max-w-[62ch] space-y-4">
              <p>
                Your email address is <strong className="[overflow-wrap:anywhere]">{email}</strong>. It can&apos;t be changed here.
              </p>
              <p>
                There is no password. When you sign in, we email you a link that works once. Anyone who can read your email can sign in as you, so keep that
                account safe.
              </p>
              <p>Signing out ends the session in this browser. Your other devices stay signed in.</p>
            </div>
          </section>
        )}

        <section aria-labelledby="close-heading" className="part">
          <h2 id="close-heading" className="part-title">
            Close account
          </h2>
          <div className="max-w-[62ch]">
            <p className="mb-4">This can&apos;t be undone, by you or by us. When you close your account:</p>
            <ul className="account-list">
              <li>{email ? "Your name, email address, profile and sign-in are removed." : "Your name, profile and this browser's access are removed."}</li>
              <li>Projects that only you have worked in are removed for good, with their files.</li>
              <li>
                In projects you shared, what you wrote stays, under the name “Former member”. Lines already in a project&apos;s record can still hold your
                name{email && " or address"}.
              </li>
              <li>If you are the professor of a project that others have worked in, you have to delete that project first.</li>
            </ul>
            {inTheWay.length > 0 ? (
              <div className="mt-6">
                <p className="font-bold">Before you can close your account, delete:</p>
                <ul>
                  {inTheWay.map((project) => (
                    <li key={project.id}>
                      <Link href={`/projects/${project.id}/settings`} className="account-blocking">
                        {project.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <CloseAccount />
            )}
          </div>
        </section>
      </div>
    </>
  );
}
