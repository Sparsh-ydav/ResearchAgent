import Link from "@/components/link";

export type ProjectPage = "paper" | "read" | "sources" | "activity" | "viva" | "settings";

const PAGES: { page: ProjectPage; path: string; label: string; professor?: boolean }[] = [
  { page: "paper", path: "", label: "Paper" },
  { page: "read", path: "/read", label: "Read & download" },
  { page: "sources", path: "/sources", label: "Sources" },
  { page: "activity", path: "/activity", label: "Activity" },
  { page: "viva", path: "/viva", label: "Viva package", professor: true },
  { page: "settings", path: "/settings", label: "Settings" },
];

/** The pages of one project. On every one of them, right under the masthead. */
export function ProjectNav({ projectId, isProfessor, current, sourcesWaiting = 0 }: { projectId: string; isProfessor: boolean; current: ProjectPage; sourcesWaiting?: number }) {
  return (
    <nav aria-label="Project" className="project-nav">
      {PAGES.filter((p) => !p.professor || isProfessor).map(({ page, path, label }) => (
        <Link key={page} href={`/projects/${projectId}${path}`} aria-current={page === current ? "page" : undefined}>
          {label}
          {page === "sources" && sourcesWaiting > 0 && (
            <>
              &nbsp;({sourcesWaiting}
              <span className="max-sm:sr-only">&nbsp;waiting</span>)
            </>
          )}
        </Link>
      ))}
    </nav>
  );
}
