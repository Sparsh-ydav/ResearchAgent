import { shortUrl } from "@/lib/profile";

export type Person = { name: string; email: string | null; affiliation: string; field: string; bio: string; website: string; orcid: string };

/** What someone says about themselves. Also the live preview on the account page. */
export function ProfileFacts({ person }: { person: Person }) {
  const work = [person.field, person.affiliation].filter(Boolean);
  const links = [
    person.website && { label: "Website", href: person.website, text: shortUrl(person.website) },
    person.orcid && { label: "ORCID", href: `https://orcid.org/${person.orcid}`, text: person.orcid },
    person.email && { label: "Email", href: `mailto:${person.email}`, text: person.email },
  ].filter((link) => !!link);

  return (
    <div className="profile-facts">
      {work.length > 0 && (
        <p className="profile-work">
          {work.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </p>
      )}
      {person.bio && <p className="profile-bio">{person.bio}</p>}
      {links.length > 0 && (
        <dl>
          {links.map(({ label, href, text }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <a href={href} rel="noopener noreferrer nofollow">
                  {text}
                </a>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
