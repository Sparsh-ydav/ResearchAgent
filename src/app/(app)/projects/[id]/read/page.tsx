import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound, redirect } from "next/navigation";
import { StatusMark } from "@/components/editor/status-mark";
import { PaperText } from "@/components/paper-text";
import { PersonLink } from "@/components/person-link";
import { ProjectNav } from "@/components/project-nav";
import { titleSize } from "@/components/sheet";
import { FigureImage } from "@/components/site/cursor-figure";
import { figureForId } from "@/components/site/figures";
import "@/components/site/reading.css";
import { REFERENCE_TITLES } from "@/lib/citations";
import type { SectionStatus } from "@/lib/database.types";
import { formatDateTime } from "@/lib/format";
import { loadPaper } from "@/lib/paper-export/load";
import { authorsOf, nameOf, referenceHome, referenceNote, referencesOf, supervisorsOf, totalWords, type MemberPaper, type PaperPerson } from "@/lib/paper-export/paper";
import { wordLabel } from "@/lib/sections";
import { getUser } from "@/lib/supabase/server";
import { parseDoc } from "@/lib/sync/schema";
import { Contents, type Entry } from "./contents";
import { Downloads } from "./downloads";

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The paper's own title: browsers also offer it as the name of the printed file. */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Read the paper" };
  const { supabase } = await getUser();
  const { data } = await supabase.from("projects").select("title").eq("id", id).maybeSingle();
  return { title: data ? `Read: ${data.title}` : "Read the paper" };
}

const COLOURS: Record<SectionStatus, string> = {
  not_started: "var(--color-ink)",
  drafting: "var(--color-ochre)",
  ready_for_review: "var(--color-blue)",
  approved: "var(--color-teal)",
};

const MOST_DOTS = 24;
const anchor = (sectionId: string) => `section-${sectionId}`;

/** The stored text, or null if it is damaged. One section must never take the whole paper down. */
function read(content: unknown) {
  try {
    return parseDoc(content);
  } catch {
    return null;
  }
}

export default async function ReadPage({ params }: Params) {
  const { id } = await params;
  const { supabase, user } = await getUser();
  if (!user) redirect(`/login?next=/projects/${id}/read`);

  const [paper, { data: waiting }] = await Promise.all([loadPaper(supabase, id, user.id), supabase.rpc("waiting_for_me")]);
  if (!paper) notFound();

  const { project, sections } = paper;
  const isProfessor = paper.role === "professor";
  const authors = authorsOf(paper);
  const supervisors = supervisorsOf(paper);
  const home = referenceHome(sections);
  const listTitle = REFERENCE_TITLES[project.citation_style];

  const longest = Math.max(0, ...sections.map((s) => s.word_count));
  const perDot = [5, 10, 25, 50, 100, 250, 500, 1000].find((n) => longest / n <= MOST_DOTS) ?? Math.ceil(longest / MOST_DOTS);
  const entries: Entry[] = sections.map((s, i) => ({
    id: anchor(s.id),
    title: s.title,
    number: i + 1,
    dots: Math.ceil(s.word_count / perDot),
    colour: COLOURS[s.status],
    empty: !s.word_count && s !== home,
  }));
  if (!home) entries.push({ id: "references", title: listTitle, dots: 0, colour: "", empty: false });

  return (
    <div className="reading">
      <ProjectNav projectId={id} isProfessor={isProfessor} current="read" sourcesWaiting={waiting?.find((w) => w.project_id === id && w.kind === "source")?.waiting ?? 0} />
      <div className="sheet reading-cover">
        <FigureImage {...figureForId(id)} size="large" className="sheet-figure" />
        <h1 className="giant sheet-title" data-long={titleSize(project.title)}>
          {project.title}
        </h1>
        <div className="sheet-work">
          <dl className="reading-people">
            <div>
              <dt>{authors.length > 1 ? "Authors" : "Author"}</dt>
              <dd>
                <People people={authors} none="No student has joined yet" />
              </dd>
            </div>
            <div>
              <dt>{supervisors.length > 1 ? "Supervisors" : "Supervisor"}</dt>
              <dd>
                <People people={supervisors} none="None" />
              </dd>
            </div>
          </dl>
          {user.email && paper.people.some((p) => p.id === user.id && !p.name.trim()) && (
            <p className="reading-hint mt-4">
              Your name isn&apos;t set, so the paper shows your email address.{" "}
              <Link href="/account" className="font-bold underline decoration-2 underline-offset-4 hover:text-blue">
                Add your name
              </Link>
            </p>
          )}
          <p className="mt-5">
            {totalWords(sections)}. As it stood on <time dateTime={paper.generated_at}>{formatDateTime(paper.generated_at)}</time>.
          </p>
          <Downloads projectId={id} />
        </div>
      </div>

      <div className="reading-page">
        <Contents entries={entries} perDot={longest ? perDot : 0} />
        <article aria-label="The paper" className="reading-paper">
          {sections.map((section, i) => {
            const doc = read(section.content);
            const written = Boolean(doc?.textContent.trim());
            return (
              <section key={section.id} id={anchor(section.id)} aria-labelledby={`${anchor(section.id)}-title`} className="reading-section" data-empty={(doc && !written) || undefined}>
                <h2 id={`${anchor(section.id)}-title`} className="reading-title">
                  <span className="reading-number">{i + 1}</span> {section.title}
                </h2>
                <div className="reading-facts">
                  <StatusMark status={section.status} />
                  <span>{wordLabel(section.word_count)}</span>
                  <Link href={`/projects/${id}/paper/${section.id}`} prefetch={false} className="btn-secondary">
                    {isProfessor ? "Open and comment" : "Edit this section"}
                    <span className="sr-only">: {section.title}</span>
                  </Link>
                </div>
                <div className="reading-body">
                  {!doc ? (
                    <p role="alert" className="font-bold text-red-800">
                      The stored text of this section is damaged, so it can&apos;t be shown here. The other sections are not affected.{" "}
                      <Link href={`/projects/${id}/paper/${section.id}/versions`} prefetch={false} className="underline underline-offset-4">
                        Read its earlier versions
                      </Link>
                    </p>
                  ) : written ? (
                    <PaperText doc={doc} inner />
                  ) : (
                    section !== home && <p className="reading-none">This section is not written yet.</p>
                  )}
                  {section === home && <References paper={paper} />}
                </div>
              </section>
            );
          })}
          {!home && (
            <section id="references" aria-labelledby="references-title" className="reading-section">
              <h2 id="references-title" className="reading-title">
                {listTitle}
              </h2>
              <div className="reading-facts">
                <Link href={`/projects/${id}/sources`} className="btn-secondary">
                  Open the sources
                </Link>
              </div>
              <div className="reading-body">
                <References paper={paper} />
              </div>
            </section>
          )}
        </article>
      </div>
    </div>
  );
}

function People({ people, none }: { people: PaperPerson[]; none: string }) {
  if (!people.length) return none;
  return people.map((p) => <PersonLink key={p.id} id={p.id} name={nameOf(p)} />);
}

function References({ paper }: { paper: MemberPaper }) {
  const list = referencesOf(paper);
  const numbered = Boolean(list[0]?.label);
  const List = numbered ? "ol" : "ul";
  return (
    <>
      {list.length ? (
        <List className="reading-references" data-numbered={numbered || undefined}>
          {list.map(({ source, label, segments }) => (
            <li key={source.id}>
              {label && <span>{label}</span>}
              <p>
                {segments.map(({ text, italic, link }, i) => {
                  const words = italic ? <em key={i}>{text}</em> : text;
                  return link ? (
                    <a key={i} href={link} target="_blank" rel="noopener noreferrer nofollow">
                      {words}
                    </a>
                  ) : (
                    words
                  );
                })}
              </p>
            </li>
          ))}
        </List>
      ) : (
        <p className="reading-none">No approved sources.</p>
      )}
      <p className="reading-note">{referenceNote(paper)}</p>
    </>
  );
}
