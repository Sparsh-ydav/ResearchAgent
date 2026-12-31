import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUser, rows } from "@/lib/supabase/server";
import { CITATION_STYLE_LABELS } from "@/lib/validation";
import { FigureImage } from "@/components/site/cursor-figure";
import { figureForId } from "@/components/site/figures";
import { GeneratePackage } from "./generate-package";

export const metadata: Metadata = { title: "Viva package" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function VivaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const { supabase, user } = await getUser();
  if (!user) redirect("/login");

  // Students get the same 404 as people outside the project.
  const member = rows(
    await supabase
      .from("project_members")
      .select("role, projects(id, title, citation_style)")
      .eq("project_id", id)
      .eq("user_id", user.id)
      .maybeSingle(),
  );
  const project = member?.projects;
  if (member?.role !== "professor" || !project) notFound();

  const contents = [
    ["The paper", `Every section as it stands now, with approved sources as its reference list in ${CITATION_STYLE_LABELS[project.citation_style]}.`],
    ["Sources", "Every source with its link, status and review note."],
    ["Versions", "Each section's saved versions, a chart of their word counts, and what changed."],
    ["AI usage log", "Every request with the original, the suggestion, the model, and your decision."],
    ["Comments", "Every thread with its quote, its replies, and whether it was resolved."],
    ["Timeline", "Everything in the activity log, in order."],
  ];

  return (
    <>
      <div className="sheet">
        <FigureImage {...figureForId(project.id)} size="large" className="sheet-figure" />
        <Link href={`/projects/${project.id}`} className="btn-secondary mb-5 w-fit bg-ground pr-3">
          Back to the project
        </Link>
        <h1 className="giant sheet-title">Viva package</h1>
        <div className="sheet-work">
          <p className="max-w-[56ch] text-xl leading-normal [overflow-wrap:anywhere]">{project.title}</p>
          <p className="mt-4 max-w-[52ch]">The whole history of this paper in one PDF, and in a ZIP that also has the records as data. It is made only from what the project has stored.</p>
        </div>
      </div>

      <div className="grow bg-stock px-(--edge) py-14">
        <div className="grid grid-cols-1 items-start gap-x-16 gap-y-14 lg:grid-cols-[1.35fr_1fr]">
          <section aria-labelledby="generate-heading" className="part min-w-0">
            <h2 id="generate-heading" className="part-title">
              Generate
            </h2>
            <GeneratePackage projectId={project.id} title={project.title} />
          </section>

          <section aria-labelledby="contents-heading" className="part min-w-0">
            <h2 id="contents-heading" className="part-title">
              What is in it
            </h2>
            <dl>
              {contents.map(([name, description]) => (
                <div key={name} className="border-t-2 border-ink py-3 first:border-t-0 first:pt-0">
                  <dt className="font-bold">{name}</dt>
                  <dd className="max-w-[52ch]">{description}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}
