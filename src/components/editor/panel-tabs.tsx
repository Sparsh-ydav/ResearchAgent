"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";

export type PanelTab<Id extends string> = {
  id: Id;
  label: string;
  /** A number worth knowing before opening the tab, with what it counts: "2" and "open". */
  count?: number;
  of?: string;
  body: ReactNode;
};

/**
 * Tabs with one panel on show. The others stay in the page, hidden, so that nothing half-written in them
 * is lost. Arrow keys move between the tabs.
 */
export function PanelTabs<Id extends string>({ label, tabs, current, onSelect }: { label: string; tabs: PanelTab<Id>[]; current: Id; onSelect(id: Id): void }) {
  const list = useRef<HTMLDivElement>(null);

  function onKeyDown(event: KeyboardEvent) {
    const at = tabs.findIndex((t) => t.id === current);
    const last = tabs.length - 1;
    const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    onSelect(tabs[to].id);
    list.current?.querySelectorAll<HTMLElement>("[role=tab]")[to]?.focus();
  }

  return (
    <>
      <div ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="panel-tabs">
        {tabs.map(({ id, label: name, count, of }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-controls={`panel-${id}`}
            aria-selected={id === current}
            tabIndex={id === current ? 0 : -1}
            onClick={() => onSelect(id)}
            className="panel-tab"
          >
            {name}
            {!!count && (
              <>
                {" "}
                <span className="panel-count">{count}</span>
                <span className="sr-only"> {of}</span>
              </>
            )}
          </button>
        ))}
      </div>
      {tabs.map(({ id, body }) => (
        <div key={id} role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={id !== current} className="panel-body">
          {body}
        </div>
      ))}
    </>
  );
}
