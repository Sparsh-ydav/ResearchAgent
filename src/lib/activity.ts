export type ActivityKind = "writing" | "comments" | "suggestions" | "sources" | "project";

/** What the activity log holds, in five kinds. A colour stays with its kind, whatever is filtered. */
export const ACTIVITY_KINDS: { kind: ActivityKind; label: string; colour: string; events: string[] }[] = [
  {
    kind: "writing",
    label: "Writing",
    colour: "#2340e0",
    events: ["section.edited", "section.status_changed", "section.added", "section.renamed", "section.removed", "section.moved", "section.goal_set", "section.defaults_added", "version.saved"],
  },
  { kind: "comments", label: "Comments", colour: "#f5ad00", events: ["comment.thread_opened", "comment.replied", "comment.resolved", "comment.reopened"] },
  { kind: "suggestions", label: "AI suggestions", colour: "#f2452d", events: ["suggestion.requested", "suggestion.created", "suggestion.approved", "suggestion.rejected"] },
  { kind: "sources", label: "Sources", colour: "#00a287", events: ["source.added", "source.edited", "source.reviewed", "source.withdrawn", "source.put_back"] },
  {
    kind: "project",
    label: "People and project",
    colour: "#0f1430",
    events: [
      "project.created", "project.updated", "project.deleted", "project.restored", "invite.created", "invite.cancelled",
      "member.joined", "member.left", "member.removed", "member.renamed", "viva.generated",
    ],
  },
];

/** Anything the list above doesn't know yet counts as the project's own. */
export function kindOf(event: string) {
  return ACTIVITY_KINDS.find((k) => k.events.includes(event)) ?? ACTIVITY_KINDS[4];
}

/** Entries in the order given, under the UTC day they belong to. */
export function byDay<T extends { created_at: string }>(entries: T[]): { day: string; entries: T[] }[] {
  const days: { day: string; entries: T[] }[] = [];
  for (const entry of entries) {
    const day = new Date(entry.created_at).toISOString().slice(0, 10);
    if (days.at(-1)?.day !== day) days.push({ day, entries: [] });
    days.at(-1)!.entries.push(entry);
  }
  return days;
}

export const CHART_DAYS = 91;
const TALLEST = 20;

export type ChartDay = { day: string; total: number; dots: ActivityKind[] };

/** Dots per day up to today, stacked by kind. `per` is how many entries one dot stands for. */
export function activityChart(entries: { created_at: string; event_type: string }[], today = new Date()): { days: ChartDay[]; per: number } {
  const counts = new Map<string, Map<ActivityKind, number>>();
  for (let i = CHART_DAYS - 1; i >= 0; i--) counts.set(new Date(today.getTime() - i * 86_400_000).toISOString().slice(0, 10), new Map());
  for (const { created_at, event_type } of entries) {
    const day = counts.get(new Date(created_at).toISOString().slice(0, 10));
    const { kind } = kindOf(event_type);
    day?.set(kind, (day.get(kind) ?? 0) + 1);
  }
  const totals = [...counts.values()].map((day) => [...day.values()].reduce((a, b) => a + b, 0));
  const per = Math.max(1, Math.ceil(Math.max(...totals) / TALLEST));
  return {
    per,
    days: [...counts].map(([day, kinds], i) => ({
      day,
      total: totals[i],
      dots: ACTIVITY_KINDS.flatMap(({ kind }) => Array<ActivityKind>(Math.ceil((kinds.get(kind) ?? 0) / per)).fill(kind)),
    })),
  };
}
