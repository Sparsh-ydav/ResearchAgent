import type { Metadata } from "next";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Sheet } from "@/components/sheet";
import { formatDate } from "@/lib/format";
import { getUser, rows } from "@/lib/supabase/server";
import { ActionButton } from "../action-button";
import { removeProject, restoreProject } from "../actions";
import { Notice } from "../notice";

export const metadata: Metadata = { title: "Deleted projects" };

export default async function DeletedProjectsPage({ searchParams }: { searchParams: Promise<{ removed?: string }> }) {
  const { removed } = await searchParams;
  const { supabase, user } = await getUser();
  if (!user) redirect("/login?next=/projects/deleted");
  const projects = rows(await supabase.rpc("deleted_projects")) ?? [];

  return (
    <Sheet figure={5} title="Deleted projects">
      {removed && (
        <Notice>
          <p>The project and its files were removed for good.</p>
        </Notice>
      )}
      <p>{projects.length ? "These are hidden from everyone who worked on them. Their record is whole, and their professor can restore them." : "There are no deleted projects."}</p>
      <ul className="mt-6" aria-label="Deleted projects">
        {projects.map((p) => (
          <li key={p.project_id} className="border-t-2 border-ink py-7">
            <h2 className="font-display text-2xl font-bold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere]">{p.title}</h2>
            <p className="mt-1 text-base [overflow-wrap:anywhere]">
              Deleted on {formatDate(p.deleted_at)} by {p.deleted_by_name}
            </p>
            {p.role === "professor" && (
              <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-2">
                <ActionButton action={restoreProject.bind(null, p.project_id)} label={`Restore ${p.title}`} pendingText="Restoring…" className="btn-outline">
                  Restore
                </ActionButton>
                {p.removable && (
                  <ConfirmDialog
                    button="Remove for good"
                    label={`Remove ${p.title} for good`}
                    className="btn-secondary min-h-12"
                    title="Remove this project for good?"
                    confirm="Remove for good"
                    pendingText="Removing…"
                    cancel="Keep it"
                    typed={p.title}
                    action={removeProject.bind(null, p.project_id, p.title)}
                  >
                    <p>
                      <strong>This cannot be undone.</strong> The paper, its versions, its sources with their files, and the whole record are destroyed.
                    </p>
                  </ConfirmDialog>
                )}
              </div>
            )}
            {!p.removable && (
              <p className="mt-2 text-base">
                {p.role === "professor"
                  ? "Someone else has worked in this project, so it can't be removed for good: that would destroy their work and the evidence for it."
                  : "Only its professor can restore it."}
              </p>
            )}
          </li>
        ))}
      </ul>
      <Link href="/projects" className="btn-secondary mt-4">
        Back to your projects
      </Link>
    </Sheet>
  );
}
