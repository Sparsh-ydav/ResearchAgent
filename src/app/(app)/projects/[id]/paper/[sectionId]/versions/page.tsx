import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound, redirect } from "next/navigation";
import type { Node } from "@tiptap/pm/model";
import { PaperText } from "@/components/paper-text";
import { ProjectNav } from "@/components/project-nav";
import { titleSize } from "@/components/sheet";
import { WordDiff } from "@/components/word-diff";
import { formatDateTime } from "@/lib/format";
import { memberLabel, memberName } from "@/lib/sections";
import { getUser, rows } from "@/lib/supabase/server";
import { parseDoc } from "@/lib/sync/schema";
import { diffRows, plainText, readsLike, reasonLabel } from "@/lib/versions";
import { LiveVersions } from "./live-versions";
import { RestoreForm } from "./restore-form";

export const metadata: Metadata = { title: "Versions" };

type Props = { params: Promise<{ id: string; sectionId: string }>; searchParams: Promise<{ v?: string; against?: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const read = (content: unknown): Node | null => {
  try {
    return parseDoc(content);
  } catch {
    return null;
  }
};

export default async function VersionsPage({ params, searchParams }: Props) {
  const { id, sectionId } = await params;
  const { v, against } = await searchParams;
  if (!UUID.test(id) || !UUID.test(sectionId)) notFound();

  const { supabase, user } = await getUser();
  if (!user) redirect(`/login?next=/projects/${id}/paper/${sectionId}/versions`);

  // RLS returns nothing for non-members, so they get the same 404 as a missing section.
  const [sectionRow, memberRows, versionRows, { data: waiting }] = await Promise.all([
    supabase.from("sections").select("title, content").eq("id", sectionId).eq("project_id", id).maybeSingle(),
    supabase.from("project_members").select("role, user_id, users(display_name, email)").eq("project_id", id),
    supabase
      .from("section_versions")
      .select("id, number, reason, restored_from, status, author_id, created_at, word_count")
      .eq("section_id", sectionId)
      .order("number", { ascending: false }),
    supabase.rpc("waiting_for_me"),
  ]);
  const [section, members, versions] = [rows(sectionRow), rows(memberRows), rows(versionRows)];
  if (!section) notFound();

  const here = `/projects/${id}/paper/${sectionId}`;
  const people = (members ?? []).map((m) => ({ user_id: m.user_id, name: memberName(m.users) }));
  const role = members?.find((m) => m.user_id === user.id)?.role;
  const isStudent = role === "student";
  const sourcesWaiting = waiting?.find((w) => w.project_id === id && w.kind === "source")?.waiting ?? 0;
  const numberOf = (versionId: string | null) => versions?.find((x) => x.id === versionId)?.number;
  const label = (x: NonNullable<typeof versions>[number]) => reasonLabel(x.reason, x.status, numberOf(x.restored_from));

  const chosen = v === undefined ? undefined : versions?.find((x) => String(x.number) === v);
  if (v !== undefined && versions && !chosen) notFound();
  const previous = chosen && versions?.find((x) => x.number === chosen.number - 1);
  const mode = against === "previous" || against === "current" ? against : null;

  const contentOf = async (versionId: string) =>
    read(rows(await supabase.from("section_versions").select("content").eq("id", versionId).maybeSingle())?.content);
  const [doc, previousDoc] = await Promise.all([chosen && contentOf(chosen.id), mode === "previous" && previous ? contentOf(previous.id) : null]);
  const current = read(section.content);

  return (
    <>
      <LiveVersions projectId={id} sectionId={sectionId} />
      <ProjectNav projectId={id} isProfessor={role === "professor"} current="paper" sourcesWaiting={sourcesWaiting} />
      <div className="px-(--edge) pb-12 pt-9">
        <Link href={here} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4 [overflow-wrap:anywhere] hover:text-blue">
          {section.title}
        </Link>
        <h1 className="giant workspace-title mt-3" data-long={titleSize("Versions")}>
          Versions
        </h1>
      </div>

      <div className={chosen ? "versions versions-open" : "versions"}>
        {chosen && (
          <section aria-labelledby="version-heading" className="min-w-0">
            <h2 id="version-heading" className="part-title">
              Version {chosen.number}
            </h2>
            <p className="[overflow-wrap:anywhere]">
              {label(chosen)}, {formatDateTime(chosen.created_at)}, {memberLabel(people, chosen.author_id)}. {chosen.word_count.toLocaleString("en-GB")}{" "}
              {chosen.word_count === 1 ? "word" : "words"}.
            </p>
            {isStudent && doc && current && (
              <RestoreForm key={chosen.id} versionId={chosen.id} number={chosen.number} same={readsLike(current, doc)} sectionPath={here} />
            )}

            <nav aria-label="How to show this version" className="my-6 flex flex-wrap gap-x-6 border-b-2 border-ink">
              {(
                [
                  [null, "Text"],
                  ["previous", "Changes from the version before"],
                  ["current", "Changes since then"],
                ] as const
              ).map(([to, name]) => (
                <Link
                  key={name}
                  href={`${here}/versions?v=${chosen.number}${to ? `&against=${to}` : ""}`}
                  aria-current={mode === to ? "page" : undefined}
                  className="filter-tab inline-flex items-center"
                >
                  {name}
                </Link>
              ))}
            </nav>

            {!doc || (mode === "current" && !current) || (mode === "previous" && previous && !previousDoc) ? (
              <p role="alert" className="font-bold text-red-800">
                This text can&apos;t be shown. Refresh to try again. If that doesn&apos;t help, the stored text is damaged.
              </p>
            ) : mode === "previous" ? (
              <SideBySide
                before={previousDoc ? plainText(previousDoc) : ""}
                after={plainText(doc)}
                beforeName={previous ? `Version ${previous.number}` : "Empty section"}
                afterName={`Version ${chosen.number}`}
              />
            ) : mode === "current" ? (
              <SideBySide before={plainText(doc)} after={plainText(current!)} beforeName={`Version ${chosen.number}`} afterName="Text now" />
            ) : (
              <PaperText doc={doc} />
            )}
          </section>
        )}

        <section aria-labelledby="list-heading" className="min-w-0">
          <h2 id="list-heading" className={chosen ? "mb-3 font-bold" : "part-title"}>
            All versions
          </h2>
          {!versions && (
            <p role="alert" className="font-bold text-red-800">
              We couldn&apos;t load the versions. Refresh to try again.
            </p>
          )}
          {versions?.length === 0 && (
            <p>
              No versions yet. One is saved when the student presses Save version, when the status changes, when an AI suggestion is approved, and every so
              often while writing.
            </p>
          )}
          <ol data-testid="versions" className="border-ink [&:not(:empty)]:border-b-2">
            {versions?.map((x) => (
              <li key={x.id} className="version-row">
                <Link href={`${here}/versions?v=${x.number}`} aria-current={x === chosen ? "page" : undefined} className="version-link">
                  Version {x.number}
                </Link>
                <span>{label(x)}</span>
                <span className="[overflow-wrap:anywhere]">{memberLabel(people, x.author_id)}</span>
                <span>{formatDateTime(x.created_at)}</span>
                <span className="tabular-nums">
                  {x.word_count.toLocaleString("en-GB")} {x.word_count === 1 ? "word" : "words"}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

function SideBySide({ before, after, beforeName, afterName }: { before: string; after: string; beforeName: string; afterName: string }) {
  if (before === after) return <p>The words are the same. Only words are compared here, not formatting.</p>;
  return (
    <table className="versus">
      <caption className="sr-only">
        Changes from {beforeName} to {afterName}, paragraph by paragraph. Only words are compared, not formatting.
      </caption>
      <thead>
        <tr>
          <th scope="col">{beforeName}</th>
          <th scope="col">{afterName}</th>
        </tr>
      </thead>
      <tbody>
        {diffRows(before, after).map((row, i) => (
          <tr key={i} className={row.changed ? "versus-changed" : undefined}>
            <td data-name={beforeName}>
              <WordDiff parts={row.before} />
            </td>
            <td data-name={afterName}>
              <WordDiff parts={row.after} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
