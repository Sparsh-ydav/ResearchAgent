import Link from "@/components/link";
import { publicEnv } from "@/lib/env";
import { SiteFooter } from "./site-footer";

const PAGES = [
  ["/help", "Help"],
  ["/about", "About"],
] as const;

/** The frame of the pages anyone can read, signed in or not. Nothing here asks who is reading. */
export function PublicPage({ current, children }: { current?: string; children: React.ReactNode }) {
  return (
    <div className="site flex min-h-screen flex-col overflow-x-clip">
      <header className="masthead flex-wrap gap-y-0!">
        <Link href="/" className="flex min-h-11 items-center font-display text-2xl font-bold tracking-[-0.02em]">
          ResearchMate
        </Link>
        <nav aria-label="Main" className="flex flex-wrap items-center gap-x-6">
          {PAGES.map(([href, name]) => (
            <Link key={href} href={href} aria-current={href === current ? "page" : undefined} className="masthead-link">
              {name}
            </Link>
          ))}
          <Link href="/projects" prefetch={false} className="btn-secondary">
            Your projects
          </Link>
        </nav>
      </header>
      <main id="main" className="flex grow flex-col">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

export type Topic = { id: string; title: string; body: React.ReactNode };

/** A list of links to the topics of a page. */
export function Contents({ topics, label }: { topics: Pick<Topic, "id" | "title">[]; label: string }) {
  return (
    <nav aria-label={label} className="contents-list">
      <ol>
        {topics.map(({ id, title }) => (
          <li key={id}>
            <a href={`#${id}`}>{title}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** A long page to read: its contents stay beside the text on wide screens, and come first on narrow ones. */
export function Leaflet({ topics, group }: { topics: Topic[]; /** Who these topics are for, on a page with several groups. */ group?: { id: string; title: string } }) {
  const Title = group ? "h3" : "h2";
  return (
    <div className="leaflet">
      <div className="leaflet-side">
        {group ? (
          <h2 id={group.id} className="giant help-group">
            {group.title}
          </h2>
        ) : (
          <h2 className="leaflet-side-title">Contents</h2>
        )}
        <Contents topics={topics} label={group ? `Contents: ${group.title}` : "Contents"} />
      </div>
      <div className="leaflet-text">
        {topics.map(({ id, title, body }) => (
          <section key={id} aria-labelledby={id} className="part">
            <Title id={id} className="part-title">
              {title}
            </Title>
            <div className="prose-plain">{body}</div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Who to write to. Without an address set, it says so in words. */
export function Contact() {
  const address = publicEnv.contactEmail();
  return address ? <a href={`mailto:${address}`}>{address}</a> : <>the person who runs this site</>;
}

/** The privacy page and the terms change together with the app. Update this when their text changes. */
export function LastUpdated() {
  return (
    <p className="mt-6 text-base">
      Last updated <time dateTime="2026-12-31">31 December 2026</time>
    </p>
  );
}
