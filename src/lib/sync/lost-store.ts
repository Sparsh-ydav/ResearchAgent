import { isObject, sameJson } from "./json";

/**
 * Words that would otherwise have gone without a word: typed here and never saved, or (`theirs`)
 * someone else's, inside a passage that was deleted here.
 */
export type Lost = { id: string; text: string; at: number; theirs?: true };

const PREFIX = "researchmate:lost:";
const listeners = new Set<() => void>();
/** Those the browser wouldn't store. They last as long as the page. */
const unstored = new Map<string, Lost>();

const announce = () => listeners.forEach((listener) => listener());

function read(key: string): Lost | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!isObject(value) || typeof value.text !== "string") return null;
    return { id: key, text: value.text, at: Number(value.at) || 0, ...(value.theirs === true && { theirs: true }) };
  } catch {
    return null;
  }
}

function storedKeys(): string[] {
  try {
    return Object.keys(localStorage);
  } catch {
    return []; // storage is blocked
  }
}

/**
 * One person's lost words in one section, kept in this browser until they dismiss them. They are
 * stored the moment they are lost, because the page may have been left by then.
 */
export function lostStore(userId: string, sectionId: string) {
  const prefix = `${PREFIX}${userId}:${sectionId}:`;
  let last: Lost[] = [];

  return {
    add(text: string, theirs = false) {
      if (!text.trim()) return;
      const entry: Lost = { id: prefix + crypto.randomUUID(), text, at: Date.now(), ...(theirs && { theirs }) };
      try {
        localStorage.setItem(entry.id, JSON.stringify({ text, at: entry.at, ...(theirs && { theirs }) }));
      } catch {
        unstored.set(entry.id, entry);
      }
      announce();
    },

    dismiss(entries: Lost[]) {
      for (const { id } of entries) {
        unstored.delete(id);
        try {
          localStorage.removeItem(id);
        } catch {}
      }
      announce();
    },

    /** All of them, oldest first. The same array as last time if nothing changed. */
    list(): Lost[] {
      const stored = storedKeys().flatMap((key) => (key.startsWith(prefix) ? (read(key) ?? []) : []));
      const kept = [...unstored.values()].filter(({ id }) => id.startsWith(prefix));
      const now = [...stored, ...kept].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
      if (!sameJson(now, last)) last = now;
      return last;
    },

    /** Calls back after a change, also one made in another tab. */
    subscribe(listener: () => void) {
      listeners.add(listener);
      window.addEventListener("storage", listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
      };
    },
  };
}
