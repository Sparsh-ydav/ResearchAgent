import { ProjectNav, type ProjectPage } from "@/components/project-nav";
import { FigureImage } from "@/components/site/cursor-figure";
import { figureForId } from "@/components/site/figures";
import type { OpenProject } from "./open-project";

/** The top of a project's inner pages: where you are, and which project it belongs to. */
export function ProjectHead({
  open: { project, isProfessor, sourcesWaiting },
  current,
  title,
  children,
}: {
  open: Pick<OpenProject, "project" | "isProfessor" | "sourcesWaiting">;
  current: ProjectPage;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <>
      <ProjectNav projectId={project.id} isProfessor={isProfessor} current={current} sourcesWaiting={sourcesWaiting} />
      <div className="sheet project-head">
        <FigureImage {...figureForId(project.id)} size="large" className="sheet-figure" />
        <h1 className="giant project-head-title">{title}</h1>
        <div className="project-head-text">
          <p className="font-bold">{project.title}</p>
          {children}
        </div>
      </div>
    </>
  );
}
