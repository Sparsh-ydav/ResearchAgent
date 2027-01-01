"use client";

import { useEffect, useRef, useState } from "react";

export type Entry = { id: string; title: string; number?: number; dots: number; colour: string; empty: boolean };

/** The paper's contents. Beside the text on wide screens, where it marks the section being read. */
export function Contents({ entries, perDot }: { entries: Entry[]; perDot: number }) {
  const [current, setCurrent] = useState<string>();
  const [all, setAll] = useState(false);
  const list = useRef<HTMLElement>(null);

  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      // Near the end the line being read moves down the window, or the last short sections would never reach it.
      const left = document.documentElement.scrollHeight - innerHeight - scrollY;
      const line = innerHeight * (1 - 0.75 * Math.min(1, Math.max(0, left / innerHeight)));
      let found: string | undefined;
      for (const { id } of entries) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top === undefined || top > line) break;
        found = id;
      }
      setCurrent(found);
    };
    const later = () => (frame ||= requestAnimationFrame(look));
    look();
    addEventListener("scroll", later, { passive: true });
    addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", later);
      removeEventListener("resize", later);
    };
  }, [entries]);

  useEffect(() => {
    // A long list scrolls by itself. Never the page, as scrollIntoView() would.
    const box = list.current!;
    const link = box.querySelector<HTMLElement>('[aria-current="true"]');
    if (!link || box.scrollHeight <= box.clientHeight) return;
    const top = link.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top < 48 || top > box.clientHeight - 72) box.scrollTop += top - box.clientHeight / 2;
  }, [current]);

  useEffect(() => {
    // The button that was pressed is gone, so carry on from the first section it brought.
    if (all) list.current!.querySelector<HTMLElement>("li:nth-child(9) a")?.focus();
  }, [all]);

  return (
    <nav ref={list} aria-labelledby="contents-heading" className="reading-contents">
      <h2 id="contents-heading" className="reading-contents-title">
        Contents
      </h2>
      <ol>
        {entries.map(({ id, title, number, dots, colour, empty }) => (
          <li key={id}>
            <a href={`#${id}`} aria-current={current === id ? "true" : undefined}>
              <span className="reading-contents-number">{number}</span>
              <span className="min-w-0">
                <span className="reading-contents-name">{title}</span>
                {empty && <span className="reading-contents-empty">Not written yet</span>}
                {dots > 0 && <span aria-hidden="true" className="reading-dots" style={{ width: dots * 9, color: colour }} />}
              </span>
            </a>
          </li>
        ))}
      </ol>
      {/* Only narrow screens cut a long list short (reading.css). */}
      {entries.length > 10 && !all && (
        <button type="button" className="reading-contents-more btn-secondary" onClick={() => setAll(true)}>
          Show all {entries.length} sections
        </button>
      )}
      {perDot > 0 && <p className="reading-contents-key">Each dot is up to {perDot.toLocaleString("en-GB")} words.</p>}
    </nav>
  );
}
