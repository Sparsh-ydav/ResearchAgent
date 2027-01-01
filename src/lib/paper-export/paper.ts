import type { Database, MemberRole } from "@/lib/database.types";
import { formatReferences, isNumbered } from "@/lib/citations";
import { memberName, wordLabel } from "@/lib/sections";
import { CITATION_STYLE_LABELS } from "@/lib/validation";

type Tables = Database["public"]["Tables"];
type Project = Tables["projects"]["Row"];
type Section = Tables["sections"]["Row"];
type Source = Tables["sources"]["Row"];

export type PaperPerson = { id: string; name: string; email: string | null; role: MemberRole; left_at?: string };
export type PaperSource = Pick<Source, "id" | "kind" | "title" | "authors" | "year" | "link" | "status" | "withdrawn_at">;
export type PaperSection = Pick<Section, "id" | "title" | "content">;

/** What it takes to print a paper. The viva package's data has all of it too. */
export type PaperData = {
  generated_at: string;
  project: Pick<Project, "title" | "citation_style">;
  people: PaperPerson[];
  sections: PaperSection[];
  sources: PaperSource[];
  /** Tells whether someone who left had written anything. Without it, `people` only has those who did. */
  timeline?: { actor_id: string | null; event_type: string }[];
};

/** The paper as its members read it, with what the reading page shows around the text. */
export type MemberPaper = Omit<PaperData, "timeline" | "sections"> & {
  project: Pick<Project, "id" | "title" | "citation_style">;
  role: MemberRole;
  sections: Pick<Section, "id" | "title" | "content" | "status" | "word_count" | "last_edited_at">[];
};

/** The students, and those who wrote part of it before they left. Being invited by mistake makes nobody an author. */
export function authorsOf({ people, timeline }: Pick<PaperData, "people" | "timeline">): PaperPerson[] {
  const wrote = (id: string) => !timeline || timeline.some((entry) => entry.actor_id === id && entry.event_type === "section.edited");
  return people.filter((p) => p.role === "student" && (!p.left_at || wrote(p.id)));
}

export const supervisorsOf = ({ people }: Pick<PaperData, "people">) => people.filter((p) => p.role === "professor" && !p.left_at);

export const nameOf = ({ name, email }: Pick<PaperPerson, "name" | "email">) => memberName({ display_name: name, email });

/** "Jun Sato, Lea Brandt and Tom Reed" */
export function nameList(people: Pick<PaperPerson, "name" | "email">[]): string {
  const names = people.map(nameOf);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
}

export const isReferenceSection = (title: string) => /^(?:references?(?: list)?|bibliography|works cited|literature cited)$/i.test(title.trim());

/** The section the reference list belongs in, if the paper has one of its own. */
export const referenceHome = <T extends { title: string }>(sections: T[]): T | undefined => sections.findLast((s) => isReferenceSection(s.title));

export const isListed = (source: Pick<PaperSource, "status" | "withdrawn_at">) => source.status === "approved" && !source.withdrawn_at;

export const referencesOf = (data: Pick<PaperData, "project" | "sources">) => formatReferences(data.sources.filter(isListed), data.project.citation_style);

/** Which sources are listed and what an entry can't say, for the reader to know. */
export function referenceNote({ project, sources }: Pick<PaperData, "project" | "sources">): string {
  const left = sources.filter((s) => !isListed(s));
  const detail = [
    { n: left.filter((s) => s.status === "questioned" && !s.withdrawn_at).length, label: "questioned" },
    { n: left.filter((s) => s.status === "pending" && !s.withdrawn_at).length, label: "waiting for review" },
    { n: left.filter((s) => s.withdrawn_at).length, label: "withdrawn" },
  ]
    .filter(({ n }) => n)
    .map(({ n, label }) => `${n} ${label}`)
    .join(", ");
  return [
    `Set in ${CITATION_STYLE_LABELS[project.citation_style]} from the project’s sources. Only approved sources are listed.`,
    left.length ? `${left.length} ${left.length === 1 ? "source was" : "sources were"} left out: ${detail}.` : sources.length ? "None were left out." : "",
    "Journal, publisher, pages and access dates aren’t recorded, so entries leave them out.",
    isNumbered(project.citation_style) ? "Entries are numbered in the order the sources were added." : "",
    "Citations in the text are as the student typed them.",
  ]
    .filter(Boolean)
    .join(" ");
}

export const totalWords = (sections: { word_count: number }[]) => wordLabel(sections.reduce((sum, s) => sum + s.word_count, 0));

/** Name for a downloaded file: "Soil microbes, 2026-12-30.docx". */
export function paperFileName(title: string, generatedAt: string, extension: string): string {
  const safe = Array.from(title.replace(/[\p{C}\p{Z}\\/:*?"<>|.]+/gu, " ").trim()).slice(0, 80).join("").trim();
  return `${safe || "Paper"}, ${generatedAt.slice(0, 10)}.${extension}`;
}

/** Saves under this name. Browsers that can't read the full name get one in plain letters. */
export function attachment(name: string): string {
  const ascii = name.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\x20-\x7e]|[%"\\]/gu, "_");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
