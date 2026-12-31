import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lostStore } from "@/lib/sync/lost-store";

/** Just enough of localStorage: its keys are its own properties. */
function storage(full = false) {
  const data: Record<string, string> = {};
  return Object.defineProperties(data, {
    getItem: { value: (key: string) => data[key] ?? null },
    setItem: {
      value: (key: string, value: string) => {
        if (full) throw new Error("QuotaExceededError");
        data[key] = value;
      },
    },
    removeItem: { value: (key: string) => void delete data[key] },
  });
}

beforeEach(() => {
  vi.stubGlobal("localStorage", storage());
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => void vi.unstubAllGlobals());

const texts = (user: string, section: string) => lostStore(user, section).list().map((l) => l.text);

describe("lostStore", () => {
  it("keeps words per person and section until they are dismissed", () => {
    lostStore("ann", "s1").add("first");
    lostStore("ann", "s1").add("  \n");
    lostStore("ann", "s2").add("elsewhere");
    lostStore("bob", "s1").add("someone else's");
    expect(texts("ann", "s1")).toEqual(["first"]);

    const store = lostStore("ann", "s1");
    const seen = store.list();
    store.add("lost after the notice was drawn");
    store.dismiss(seen);
    expect(texts("ann", "s1")).toEqual(["lost after the notice was drawn"]);
    expect(texts("ann", "s2")).toEqual(["elsewhere"]);
    expect(texts("bob", "s1")).toEqual(["someone else's"]);
  });

  it("tells every open notice, and answers with the same list while nothing changes", () => {
    const store = lostStore("ann", "s1");
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    lostStore("ann", "s1").add("from a page that was left");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.list()).toBe(store.list());
    window.dispatchEvent(new Event("storage"));
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    lostStore("ann", "s1").add("more");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("still shows words the browser won't store, and skips records it can't read", () => {
    vi.stubGlobal("localStorage", storage(true));
    const store = lostStore("ann", "s3");
    store.add("no room");
    expect(texts("ann", "s3")).toEqual(["no room"]);
    store.dismiss(store.list());
    expect(texts("ann", "s3")).toEqual([]);

    vi.stubGlobal("localStorage", storage());
    localStorage.setItem("researchmate:lost:ann:s3:x", "{broken");
    expect(texts("ann", "s3")).toEqual([]);
  });
});
