import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUser, rows } from "@/lib/supabase/server";
import type { SourceStatus } from "@/lib/database.types";
import { formatDate, formatDateTime } from "@/lib/format";
import { SOURCE_STATUS_LABELS, safeHref } from "@/lib/sources";
import { FigureImage } from "@/components/site/cursor-figure";
import { figureForId } from "@/components/site/figures";
import { AddSourceForm } from "./add-source-form";
import { LiveSources } from "./live-sources";
import { CorrectSource } from "./correct-source";
import { ReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Sources" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Colour marks the data; the words beside it carry the meaning. */
const DOT: Record<SourceStatus, string> = {
  pending: "border-2 border-ink",
  approved: "bg-teal",
  questioned: "bg-red",
};

function Dot({ status }: { status: SourceStatus }) {
  return <span aria-hidden="true" className={`inline-block size-3.5 shrink-0 rounded-full ${DOT[status]}`} />;
}

export default async function SourcesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  // RLS returns nothing for non-members, so they get the same 404 as a missing project.
  const project = rows(await supabase.from("projects").select("id, title").eq("id", id).maybeSingle());
  if (!project) notFound();

  const [memberRows, sourceRows] = await Promise.all([
    supabase.from("project_members").select("role, user_id, users(display_name, email)").eq("project_id", project.id),
    supabase.from("sources").select("*").eq("project_id", project.id).order("created_at", { ascending: false }),
  ]);
  const [members, sources] = [rows(memberRows), rows(sourceRows)];

  const isProfessor = members?.find((m) => m.user_id === user.id)?.role === "professor";
  const nameOf = (userId: string | null) => {
    const person = members?.find((m) => m.user_id === userId)?.users;
    return person?.display_name || person?.email || "a former member";
  };

  return (
    <>
      <LiveSources projectId={project.id} />
      <div className="sheet">
        <FigureImage {...figureForId(project.id)} size="large" className="sheet-figure" />
        <Link href={`/projects/${project.id}`} className="btn-secondary mb-5 w-fit bg-ground pr-3">
          Back to the project
        </Link>
        <h1 className="giant sheet-title">Sources</h1>
        <div className="sheet-work">
          <p className="max-w-[56ch] text-xl leading-normal [overflow-wrap:anywhere]">{project.title}</p>
          {!!sources?.length && (
            <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
              {(["pending", "approved", "questioned"] as const).map((status) => (
                <div key={status} className="flex flex-col-reverse justify-end">
                  <dt className="flex items-center gap-2">
                    <Dot status={status} />
                    {SOURCE_STATUS_LABELS[status]}
                  </dt>
                  <dd className="font-display text-3xl font-bold tracking-[-0.03em]">{sources.filter((s) => s.status === status && !s.withdrawn_at).length}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>

      <div className="grow bg-stock px-(--edge) py-14">
        <div className="grid grid-cols-1 items-start gap-x-16 gap-y-14 lg:grid-cols-[1.35fr_1fr]">
          <section aria-labelledby="list-heading" className="part min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <h2 id="list-heading" className="part-title">
                In this project
              </h2>
              <a href="#add-heading" className="btn-secondary lg:hidden">
                Add a source
              </a>
            </div>
            {!sources && (
              <p role="alert" className="font-bold text-red-800">
                We couldn&apos;t load the sources. Refresh to try again.
              </p>
            )}
            {sources?.length === 0 && <p className="max-w-[48ch]">No sources yet. Add the first paper, book or page this project relies on.</p>}
            {!!sources?.length && (
              <ul data-testid="sources">
                {sources.map((s) => {
                  const href = safeHref(s.link);
                  const url = href && new URL(href);
                  return (
                    <li key={s.id} className="border-t-2 border-ink py-5 first:border-t-0 first:pt-0 [overflow-wrap:anywhere]">
                      <h3 className="font-display text-2xl font-bold leading-tight tracking-[-0.02em]">{s.title}</h3>
                      {(s.authors || s.year) && <p className="mt-1">{[s.authors, s.year].filter(Boolean).join(", ")}</p>}
                      <p className="mt-1 flex flex-wrap gap-x-6">
                        {s.kind === "pdf" && (
                          <a href={`/projects/${project.id}/sources/${s.id}/file`} target="_blank" className="btn-secondary">
                            Open PDF<span className="sr-only"> of {s.title} in a new tab</span>
                          </a>
                        )}
                        {/* The address itself is the link text, so nobody is surprised by where it goes. */}
                        {url ? (
                          <a href={url.href} target="_blank" rel="noopener noreferrer nofollow" className="btn-secondary min-w-0 whitespace-normal">
                            <span className="min-w-0">
                              {url.host + url.pathname.replace(/\/$/, "") + url.search}
                              <span className="sr-only"> (opens in a new tab)</span>
                            </span>
                          </a>
                        ) : (
                          s.link && <span>{s.link}</span>
                        )}
                      </p>
                      <p className="text-base">
                        Added by {nameOf(s.uploaded_by)} on <time dateTime={s.created_at}>{formatDateTime(s.created_at)}</time>
                      </p>
                      <p className="mt-3 flex flex-wrap items-center gap-x-2.5">
                        {!s.withdrawn_at && <Dot status={s.status} />}
                        <strong>{s.withdrawn_at ? `Withdrawn by ${nameOf(s.withdrawn_by)}. Not in the reference list.` : SOURCE_STATUS_LABELS[s.status]}</strong>
                        {s.reviewed_at && !s.withdrawn_at && (
                          <span className="text-base">
                            by {nameOf(s.reviewed_by)} on <time dateTime={s.reviewed_at}>{formatDate(s.reviewed_at)}</time>
                          </span>
                        )}
                      </p>
                      {s.review_note && <p className="mt-1 max-w-[60ch] whitespace-pre-line">{s.review_note}</p>}
                      <CorrectSource projectId={project.id} source={s} />
                      {isProfessor && !s.withdrawn_at && <ReviewForm projectId={project.id} sourceId={s.id} title={s.title} status={s.status} note={s.review_note} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="add-heading" className="part min-w-0">
            <h2 id="add-heading" tabIndex={-1} className="part-title scroll-mt-6">
              Add a source
            </h2>
            <AddSourceForm projectId={project.id} canUpload={!user.is_anonymous} />
          </section>
        </div>
      </div>
    </>
  );
}
