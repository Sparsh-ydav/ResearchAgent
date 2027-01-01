import type { Metadata } from "next";
import { rows } from "@/lib/supabase/server";
import type { SourceStatus } from "@/lib/database.types";
import { everyRow } from "@/lib/comments";
import { formatDate, formatDateTime } from "@/lib/format";
import { memberName } from "@/lib/sections";
import { SOURCE_STATUS_LABELS, safeHref } from "@/lib/sources";
import { FilterForm } from "../../filter-form";
import { LiveRefresh } from "../live-refresh";
import { openProject } from "../open-project";
import { ProjectHead } from "../project-head";
import { AddPanel } from "./add-panel";
import { AddSourceForm } from "./add-source-form";
import { CorrectSource } from "./correct-source";
import { ReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Sources" };

/** With this many or fewer, the list is quicker to read than to search. */
const FEW = 6;

/** Colour marks the data; the words beside it carry the meaning. */
const DOT: Record<SourceStatus, string> = {
  pending: "border-2 border-ink",
  approved: "bg-teal",
  questioned: "bg-red",
};

function Dot({ status }: { status: SourceStatus }) {
  return <span aria-hidden="true" className={`inline-block size-3.5 shrink-0 rounded-full ${DOT[status]}`} />;
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const SHOWN = ["all", "pending", "approved", "questioned", "withdrawn"] as const;

export default async function SourcesPage({ params, searchParams }: Props) {
  const open = await openProject(params);
  const { supabase, user, project, members, isProfessor } = open;
  const query = await searchParams;
  const one = (name: string) => [query[name]].flat()[0] ?? "";

  const all = await everyRow((from, to) =>
    supabase.from("sources").select("*").eq("project_id", project.id).order("created_at", { ascending: false }).order("id").range(from, to),
  );
  if (!all) return rows({ data: null, error: { message: "the sources could not be loaded" } });

  const gone = [...new Set(all.flatMap((s) => [s.uploaded_by, s.reviewed_by, s.withdrawn_by]))].filter((id): id is string => !!id && !members.some((m) => m.id === id));
  const former = gone.length ? (rows(await supabase.from("users").select("id, display_name, email").in("id", gone)) ?? []) : [];
  const nameOf = (id: string | null) => {
    const person = former.find((f) => f.id === id);
    return members.find((m) => m.id === id)?.name ?? (person ? memberName(person) : "a former member");
  };

  const long = all.length > FEW;
  const q = long ? one("q").trim().slice(0, 200) : "";
  const status = (long && SHOWN.find((s) => s === one("status"))) || "all";
  const isShown = (s: (typeof all)[number]) =>
    (status === "all" || (status === "withdrawn" ? !!s.withdrawn_at : s.status === status && !s.withdrawn_at)) &&
    q.toLowerCase().split(/\s+/).every((word) => `${s.title} ${s.authors} ${s.year ?? ""} ${s.link ?? ""}`.toLowerCase().includes(word));
  const sources = all.filter(isShown);
  const count = (s: SourceStatus) => all.filter((x) => x.status === s && !x.withdrawn_at).length;

  return (
    <>
      <LiveRefresh projectId={project.id} on={["sources"]} />
      <ProjectHead open={open} current="sources" title="Sources">
        {all.length > 0 && (
          <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-2">
            {(["pending", "approved", "questioned"] as const).map((s) => (
              <div key={s} className="flex flex-row-reverse items-baseline justify-end gap-2.5">
                <dt className="flex items-center gap-2">
                  {SOURCE_STATUS_LABELS[s]}
                  <Dot status={s} />
                </dt>
                <dd className="font-display text-3xl font-bold tracking-[-0.03em]">{count(s)}</dd>
              </div>
            ))}
          </dl>
        )}
      </ProjectHead>

      <div className="grow bg-stock px-(--edge) pb-20 pt-12">
        <div className="sources-page">
          {/* First for the keyboard and on a phone; beside the list on a wide screen. */}
          <AddPanel startOpen={all.length === 0}>
            <AddSourceForm projectId={project.id} canUpload={!user.is_anonymous} />
          </AddPanel>

          <section aria-labelledby="list-heading" className="part sources-list">
            <h2 id="list-heading" className="part-title">
              In this project
            </h2>
            {all.length === 0 && <p className="max-w-[48ch]">No sources yet. Add the first paper, book or page this project relies on.</p>}
            {long && (
              <FilterForm
                label="Find a source"
                hint="Title, author, year or address"
                values={{ q, status }}
                choices={[
                  {
                    name: "status",
                    label: "Show",
                    options: SHOWN.filter((s) => s !== "withdrawn" || all.some((x) => x.withdrawn_at)).map((s) => ({
                      value: s,
                      label: s === "all" ? "All" : s === "withdrawn" ? "Withdrawn" : SOURCE_STATUS_LABELS[s],
                    })),
                  },
                ]}
                found={sources.length === all.length ? `${all.length} sources` : `${sources.length} of ${all.length} sources`}
              />
            )}
            {long && sources.length === 0 && <p>No source matches.</p>}
            {sources.length > 0 && (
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
                      <div className="source-tools">
                        {isProfessor && !s.withdrawn_at && <ReviewForm projectId={project.id} sourceId={s.id} title={s.title} status={s.status} note={s.review_note} />}
                        <CorrectSource projectId={project.id} source={s} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
