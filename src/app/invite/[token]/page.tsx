import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { AcceptButton } from "./accept-button";

export const metadata: Metadata = { title: "Project invitation" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { supabase, user } = await getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);

  const { data } = await supabase.rpc("get_invite_preview", { p_token: token });
  const invite = data?.[0];

  let body: React.ReactNode;
  if (!invite) {
    body = <p>This invite link isn&apos;t valid. Check you copied the whole link, or ask your supervisor for a new one.</p>;
  } else if (invite.status === "used") {
    body = (
      <p>
        This invite has already been used. If that was you, find the project under{" "}
        <Link href="/projects" className="underline">your projects</Link>.
      </p>
    );
  } else if (invite.status === "expired") {
    body = <p>This invite expired on {formatDateTime(invite.expires_at)}. Ask {invite.invited_by} to send a new one.</p>;
  } else if (user.is_anonymous) {
    body = (
      <div className="space-y-4">
        <p>
          <strong>{invite.invited_by}</strong> has invited <strong>{invite.email}</strong> to join{" "}
          <strong>{invite.project_title}</strong>. You&apos;re browsing as a guest, so sign in with that address to accept.
        </p>
        <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className="btn-primary">
          Sign in as {invite.email}
        </Link>
      </div>
    );
  } else if (invite.email !== user.email?.toLowerCase()) {
    body = (
      <p>
        This invite was sent to <strong>{invite.email}</strong>, but you&apos;re signed in as{" "}
        <strong>{user.email}</strong>. Sign out and sign in with the invited address to accept it.
      </p>
    );
  } else {
    body = (
      <div className="space-y-4">
        <p>
          <strong>{invite.invited_by}</strong> has invited you to join <strong>{invite.project_title}</strong> as a
          student.
        </p>
        <p className="text-sm text-slate-700">This invite expires {formatDateTime(invite.expires_at)}.</p>
        <AcceptButton token={token} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg">
      <div className="card space-y-4">
        <h1 className="text-2xl font-bold">Project invitation</h1>
        {body}
      </div>
    </div>
  );
}
