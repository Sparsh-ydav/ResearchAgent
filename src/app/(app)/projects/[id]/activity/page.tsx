import type { Metadata } from "next";
import Link from "@/components/link";
import { Avatar } from "@/components/site/avatar";
import { ACTIVITY_KINDS, CHART_DAYS, byDay, kindOf } from "@/lib/activity";
import { everyRow } from "@/lib/comments";
import { memberName } from "@/lib/sections";
import { rows } from "@/lib/supabase/server";
import { lookups, sentence } from "@/lib/viva/text";
import type { VivaData } from "@/lib/viva/types";
import { LiveRefresh } from "../live-refresh";
import { openProject } from "../open-project";
import { ProjectHead } from "../project-head";
import { ActivityChart } from "./activity-chart";

export const metadata: Metadata = { title: "Activity" };

const PAGE = 50;
type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const time = (at: string) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

export default async function ActivityPage({ params, searchParams }: Props) {
  const open = await openProject(params);
  const { supabase, project, members } = open;
  const query = await searchParams;
  const one = (name: string) => [query[name]].flat()[0] ?? "";

  const log = () => supabase.from("activity_log").select("id, actor_id, event_type, entity_type, entity_id, payload, created_at, prev_hash, hash").eq("project_id", project.id);
  const since = new Date(new Date().setUTCHours(0, 0, 0, 0) - (CHART_DAYS - 1) * 86_400_000).toISOString();

  // Everyone who was ever part of the project, so that people who left can be looked up too.
  const joined = rows(await supabase.from("activity_log").select("actor_id").eq("project_id", project.id).in("event_type", ["project.created", "member.joined"]));
  const ids = [...new Set([...members.map((m) => m.id), ...(joined ?? []).flatMap((j) => j.actor_id ?? [])])];

  const kind = ACTIVITY_KINDS.find((k) => k.kind === one("kind"));
  const person = ids.includes(one("person")) ? one("person") : null;
  const before = /^\d{1,15}$/.test(one("before")) ? Number(one("before")) : null;

  let page = log();
  if (kind) page = page.in("event_type", kind.events);
  if (person) page = page.eq("actor_id", person);
  if (before) page = page.lt("id", before);

  const [entryRows, recent, userRows, sectionRows] = await Promise.all([
    page.order("id", { ascending: false }).limit(PAGE + 1),
    everyRow((from, to) => {
      let q = supabase.from("activity_log").select("created_at, event_type").eq("project_id", project.id).gte("created_at", since);
      if (kind) q = q.in("event_type", kind.events);
      if (person) q = q.eq("actor_id", person);
      return q.order("id").range(from, to);
    }),
    supabase.from("users").select("id, display_name, email").in("id", ids),
    supabase.from("sections").select("id, title").eq("project_id", project.id),
  ]);
  const found = rows(entryRows) ?? [];
  const entries = found.slice(0, PAGE);
  const users = rows(userRows) ?? [];
  const names = lookups({
    people: users.map((u) => ({ id: u.id, name: u.display_name, email: u.email })),
    sections: rows(sectionRows) ?? [],
    versions: [],
  } as unknown as VivaData);

  const people = ids.map((id) => ({ id, name: memberName(users.find((u) => u.id === id) ?? null) }));
  const address = (changed: { kind?: string; person?: string; before?: string }) => {
    const next = new URLSearchParams(Object.entries({ kind: kind?.kind, person: person ?? undefined, ...changed }).filter((e): e is [string, string] => !!e[1]));
    return `/projects/${project.id}/activity${next.size ? `?${next}` : ""}`;
  };

  return (
    <>
      {!before && <LiveRefresh projectId={project.id} on={["steps", "sections", "sources", "comments", "suggestions", "versions"]} />}
      <ProjectHead open={open} current="activity" title="Activity">
        <p className="mt-2 max-w-[48ch]">Everything that was done in this project, and by whom. An entry can never be changed.</p>
      </ProjectHead>

      <div className="grow bg-stock px-(--edge) pb-28 pt-16">
        <div className="activity-filters">
          <nav aria-label="Kind of activity" className="filter-choice">
            <Link href={address({ kind: undefined })} scroll={false} className="filter-tab inline-flex items-center" aria-current={!kind ? "page" : undefined}>
              Everything
            </Link>
            {ACTIVITY_KINDS.map((k) => (
              <Link key={k.kind} href={address({ kind: k.kind })} scroll={false} className="filter-tab inline-flex items-center gap-2" aria-current={kind === k ? "page" : undefined}>
                <span aria-hidden="true" className="size-3 rounded-full" style={{ background: k.colour }} />
                {k.label}
              </Link>
            ))}
          </nav>
          {people.length > 1 && (
            <nav aria-label="Person" className="filter-choice">
              <Link href={address({ person: undefined })} scroll={false} className="filter-tab inline-flex items-center" aria-current={!person ? "page" : undefined}>
                Everyone
              </Link>
              {people.map((p) => (
                <Link key={p.id} href={address({ person: p.id })} scroll={false} className="filter-tab inline-flex min-w-0 items-center gap-2" aria-current={person === p.id ? "page" : undefined}>
                  <Avatar id={p.id} size={24} />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
                </Link>
              ))}
            </nav>
          )}
        </div>

        {!before && recent && <ActivityChart entries={recent} />}

        {entries.length === 0 && <p className="mt-10">{before ? "There is nothing older." : "Nothing recorded for this choice yet."}</p>}
        {before && (
          <Link href={address({})} className="btn-secondary mt-4">
            Newest
          </Link>
        )}
        {byDay(entries).map(({ day, entries: own }) => (
          <section key={day} aria-labelledby={`day-${day}`} className="activity-day">
            <h2 id={`day-${day}`}>{longDay(day)}</h2>
            <ol>
              {own.map((entry) => {
                const text = sentence(entry, names).replace(/^a former/, "A former"); // never touch someone's name
                return (
                  <li key={entry.id} className="activity-entry">
                    <time dateTime={entry.created_at}>{time(entry.created_at)}</time>
                    <span aria-hidden="true" className="activity-dot" style={{ background: kindOf(entry.event_type).colour }} />
                    <p>{text}</p>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
        {found.length > PAGE && (
          <Link href={address({ before: String(entries.at(-1)!.id) })} className="btn-outline mt-10">
            Older
          </Link>
        )}
        <p className="mt-10 text-base">Times are in UTC. Edits to a section appear at most once every 15 minutes.</p>
      </div>
    </>
  );
}
