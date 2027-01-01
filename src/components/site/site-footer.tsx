import Link from "@/components/link";
import { MOTTO, MOTTO_HASH } from "./motto";
import { Seal } from "./seal";

const PAGES = [
  ["/projects", "Projects"],
  ["/help", "Help"],
  ["/about", "About"],
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/contact", "Contact"],
];

/** The foot of every page, the writing screen included, so it is still and in one colour. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-seal">
        <Seal hash={MOTTO_HASH.slice(0, 32)} />
        <Seal hash={MOTTO_HASH.slice(32)} />
      </div>
      <div className="site-footer-row">
        <p>
          <span className="font-display text-xl font-bold tracking-[-0.02em]">{MOTTO}</span>{" "}
          <span className="block">The dots are the fingerprint of that sentence.</span>
        </p>
        <nav aria-label="Site">
          <ul>
            {PAGES.map(([href, name]) => (
              <li key={href}>
                {/* Opening Projects can start a guest account, so it isn't fetched ahead. */}
                <Link href={href} prefetch={false}>
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
