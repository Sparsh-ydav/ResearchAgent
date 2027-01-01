import type { MemberRole, SectionStatus } from "@/lib/database.types";
import type { Waiting } from "@/lib/sections";

const DAY = 86_400_000;

/** How long is left until a `YYYY-MM-DD` date, counted in UTC days like every date on the site. */
export function timeLeft(deadline: string, today = new Date()): { label: string; overdue: boolean } {
  const days = Math.round((Date.parse(`${deadline.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today.toISOString().slice(0, 10)}T00:00:00Z`)) / DAY);
  if (days < 0) return { label: `Overdue by ${-days} ${days === -1 ? "day" : "days"}`, overdue: true };
  if (days < 2) return { label: days ? "Due tomorrow" : "Due today", overdue: false };
  return { label: days <= 90 ? `${days} days left` : `${Math.round(days / 30.4)} months left`, overdue: false };
}

/** Whether what someone typed is this title. Capitals, spacing and the shape of quotes don't count. */
export function sameTitle(typed: string, title: string): boolean {
  const plain = (text: string) => text.normalize("NFKC").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
  return plain(typed) === plain(title);
}

type Section = { id: string; title: string; status: SectionStatus; last_edited_at: string | null };
export type Overview = { id: string; role: MemberRole; sections: Section[]; hasStudent: boolean };
export type Step = { verb: string; what?: string; href: string };

/** Where to carry on: a student in the section edited last, a professor at the first thing to review. */
export function nextStep({ id, role, sections, hasStudent }: Overview, waiting: Waiting[]): Step {
  const home = `/projects/${id}`;
  const at = (verb: string, section: Section): Step => ({ verb, what: section.title, href: `${home}/paper/${section.id}` });
  const read = { verb: "Read the paper", href: `${home}/read` };

  if (role === "professor") {
    const mine = waiting.filter((w) => w.project_id === id);
    const ready = sections.find((s) => s.status === "ready_for_review");
    if (ready) return at("Review", ready);
    const suggested = sections.find((s) => mine.some((w) => w.kind === "suggestion" && w.section_id === s.id));
    if (suggested) return at("Decide on suggestions", suggested);
    if (mine.some((w) => w.kind === "source")) return { verb: "Review sources", href: `${home}/sources` };
    return hasStudent ? read : { verb: "Invite your student", href: home };
  }
  const open = sections.filter((s) => s.status !== "approved");
  if (!open.length) return sections.length ? read : { verb: "Open the project", href: home };
  const last = open.reduce((a, b) => ((b.last_edited_at ?? "") > (a.last_edited_at ?? "") ? b : a));
  return at(last.last_edited_at ? "Continue writing" : "Start writing", last);
}

export type ListItem = { title: string; role: MemberRole; deadline: string | null; lastActivity: string; people: string[] };
export type ListView = { q: string; show: "all" | "supervising" | "writing"; sort: "activity" | "deadline" };

/** The view written in the address. Anything unknown means the default. */
export function readView(params: Record<string, string | string[] | undefined>): ListView {
  const one = (name: string) => [params[name]].flat()[0] ?? "";
  return {
    q: one("q").trim().slice(0, 200),
    show: one("show") === "supervising" || one("show") === "writing" ? (one("show") as ListView["show"]) : "all",
    sort: one("sort") === "deadline" ? "deadline" : "activity",
  };
}

export function applyView<T extends ListItem>(items: T[], { q, show, sort }: ListView): T[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return items
    .filter((p) => show === "all" || p.role === (show === "supervising" ? "professor" : "student"))
    .filter((p) => words.every((word) => [p.title, ...p.people].some((text) => text.toLowerCase().includes(word))))
    .sort((a, b) => (sort === "deadline" ? (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") : 0) || b.lastActivity.localeCompare(a.lastActivity));
}
