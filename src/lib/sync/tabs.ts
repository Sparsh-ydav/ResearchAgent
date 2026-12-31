import type { Json } from "@/lib/database.types";
import { isObject } from "./json";
import type { Pending, SyncSession } from "./session";

/**
 * Unsent edits live in localStorage, one record per open editor, named after its client id. Each
 * editor holds a Web Lock on its client id, and the browser frees the lock when the tab closes or
 * crashes. So a record whose lock is free was left behind and may be taken over, and a record whose
 * lock is held belongs to a live tab and is left alone.
 */
const recordPrefix = (userId: string, sectionId: string) => `researchmate:unsent:${userId}:${sectionId}:`;
const tabKey = (sectionId: string) => `researchmate:tab:${sectionId}`;

type Release = () => void;

export type Claim = {
  clientId: string;
  /** Edits this editor continues with. */
  pending: Pending | null;
  /** Edits left behind by other closed tabs, to be sent in the background. */
  others: { pending: Pending; release: Release }[];
  release: Release;
};

function newClientId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

function tryLock(clientId: string): Promise<Release | null> {
  // Without Web Locks (only on plain http) we can't tell whose record it is, so nobody takes it over.
  if (!navigator.locks) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(`researchmate:${clientId}`, { ifAvailable: true }, (lock) => {
        if (!lock) return resolve(null);
        return new Promise<void>((release) => resolve(release));
      })
      .catch(reject);
  });
}

async function lock(clientId: string, patience: number): Promise<Release | null> {
  const giveUpAt = Date.now() + patience;
  for (;;) {
    const release = await tryLock(clientId);
    if (release || Date.now() >= giveUpAt) return release;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

function read(key: string): (Pending & { savedAt: number }) | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!isObject(value)) return null;
    const { clientId, version, steps, savedAt } = value;
    if (typeof clientId !== "string" || typeof version !== "number" || !Array.isArray(steps) || !steps.length) return null;
    return { clientId, version, steps: steps as Json[], savedAt: Number(savedAt) || 0 };
  } catch {
    return null;
  }
}

function recordKeys(prefix: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(prefix));
  } catch {
    return []; // storage is blocked
  }
}

/** Gives an editor its client id, along with any edits left behind in this browser. */
export async function claimTab(userId: string, sectionId: string): Promise<Claim> {
  // Editors of this page that are still sending in the background hand their edits over: through the
  // browser's storage, or directly if that is full or blocked.
  const direct: { pending: Pending; release: Release }[] = [];
  background.get(sectionId)?.forEach((session) => {
    const pending = session.pending();
    if (pending && !session.keepNow()) direct.push({ pending, release: () => {} });
    session.end();
  });

  let previous: string | null = null;
  try {
    previous = sessionStorage.getItem(tabKey(sectionId));
  } catch {}

  const prefix = recordPrefix(userId, sectionId);
  const rank = (r: Pending & { savedAt: number }) => (r.clientId === previous ? Infinity : r.savedAt);
  const records = recordKeys(prefix)
    .flatMap((key) => read(key) ?? [])
    .sort((a, b) => rank(b) - rank(a));

  const claimed = direct;
  for (const { clientId } of records) {
    // Locks are freed a moment after a tab closes; after a reload, that tab was this one.
    const release = await lock(clientId, clientId === previous ? 3000 : 200);
    const pending = release && read(prefix + clientId); // it may have been sent since
    if (pending) claimed.push({ pending, release });
    else release?.();
  }

  const [mine, ...others] = claimed;
  const clientId = mine?.pending.clientId ?? newClientId();
  const release = mine?.release ?? (await lock(clientId, 0)) ?? (() => {});
  try {
    sessionStorage.setItem(tabKey(sectionId), clientId);
  } catch {}
  return { clientId, pending: mine?.pending ?? null, others, release };
}

/** Returns the function that keeps one editor's unsent edits. It answers whether that worked. */
export function pendingStore(userId: string, sectionId: string, clientId: string) {
  const key = recordPrefix(userId, sectionId) + clientId;
  return (pending: Pending | null): boolean => {
    try {
      if (pending) localStorage.setItem(key, JSON.stringify({ ...pending, savedAt: Date.now() }));
      else localStorage.removeItem(key);
      return true;
    } catch {
      try {
        // Out of space. A record made on the same version holds the first of these edits, which is
        // better than nothing; any other is out of date, which is worse.
        if (pending && read(key)?.version !== pending.version) localStorage.removeItem(key);
      } catch {}
      return false;
    }
  };
}

const background = new Map<string, Set<SyncSession>>();

/** Lets a session without an editor finish sending, then frees its lock. */
export function finishInBackground(sectionId: string, session: SyncSession, release: Release) {
  const sessions = background.get(sectionId) ?? new Set();
  background.set(sectionId, sessions.add(session));
  session.detach(() => {
    sessions.delete(session);
    release();
  });
}
