import { collab } from "prosemirror-collab";
import { splitBlock, setBlockType } from "@tiptap/pm/commands";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Json } from "@/lib/database.types";
import { sameJson } from "@/lib/sync/json";
import { textInSteps } from "@/lib/sync/lost";
import { openPending, openState } from "@/lib/sync/open";
import { EMPTY_DOC, PaperError, applySteps, checkDoc, paperSchema, parseDoc } from "@/lib/sync/schema";
import { addAnchor, anchoredPassages } from "@/lib/sync/marks";
import { SyncSession, TIMING, parseStepsMessage, type Pending, type SaveResult, type StepsMessage, type SyncStatus } from "@/lib/sync/session";
import { PAGE, replay, stepPages, type StepRow } from "@/lib/sync/steps";

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const docOf = (...texts: string[]) => ({ type: "doc", content: texts.map(para) });

/** Server actions accept only plain objects. */
function expectPlain(value: unknown) {
  if (typeof value !== "object" || value === null) return;
  if (!Array.isArray(value)) expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
  Object.values(value).forEach(expectPlain);
}

/** Behaves like save_section_steps() and the section_steps table. */
class Server {
  log: StepRow[] = [];
  content: Json;
  peers = new Set<Peer>();
  /** What goes wrong with the next saves. */
  faults: ("offline" | "lost answer" | "refused")[] = [];
  /** Broadcasts are announced without their steps, or not at all. */
  broadcasts: "full" | "bare" | "none" = "full";
  /** Resolved before each answer, so a test can hold saves back. */
  gate: Promise<void> = Promise.resolve();
  saves = 0;
  inFlight = 0;
  mostInFlight = 0;

  constructor(readonly start: Json = EMPTY_DOC) {
    this.content = start;
  }

  get version() {
    return this.log.length;
  }

  save = async (version: number, clientId: string, steps: Json[]): Promise<SaveResult> => {
    this.mostInFlight = Math.max(this.mostInFlight, ++this.inFlight);
    try {
      this.saves++;
      await this.gate;
      const fault = this.faults.shift();
      if (fault === "offline") throw new Error("offline");
      if (fault === "refused") return { status: "refused", message: "No." };
      if (version !== this.version) return { status: "conflict", version: this.version };
      expect(steps.length).toBeLessThanOrEqual(500);
      expectPlain(steps);
      this.append(clientId, steps);
      if (fault === "lost answer") throw new Error("lost answer");
      return { status: "saved", version: this.version };
    } finally {
      this.inFlight--;
    }
  };

  append(clientId: string, steps: Json[]) {
    const base = this.version;
    this.content = applySteps(parseDoc(this.content), steps).toJSON();
    steps.forEach((step, i) => this.log.push({ version: base + i + 1, step, client_id: clientId }));
    if (this.broadcasts === "none") return;
    const message: StepsMessage = { base_version: base, version: this.version, client_id: clientId, steps: this.broadcasts === "full" ? steps : null };
    this.peers.forEach((peer) => peer.session.remote(message));
  }

  fetchPage = async (after: number, limit: number) => this.log.slice(after, after + Math.min(limit, 1000));
}

/** One open editor, without the screen. */
class Peer {
  state: EditorState;
  session: SyncSession;
  status!: SyncStatus;
  lost: string[] = [];
  removed: string[] = [];
  stored: Pending | null = null;
  storageWorks = true;
  busy = false;

  constructor(readonly server: Server, id: string, state?: EditorState) {
    this.state = state ?? EditorState.create({ doc: parseDoc(server.content), plugins: [collab({ version: server.version, clientID: id })] });
    this.session = new SyncSession({
      host: { state: () => this.state, dispatch: (tr) => this.apply(tr), busy: () => this.busy },
      fetchPage: server.fetchPage,
      save: server.save,
      keep: (pending) => {
        this.stored = this.storageWorks ? (JSON.parse(JSON.stringify(pending)) as Pending | null) : null;
        return this.storageWorks;
      },
      onStatus: (status) => (this.status = status),
      onLost: (text) => this.lost.push(text),
      onRemoved: (text) => this.removed.push(text),
    });
    server.peers.add(this);
    this.session.start();
  }

  apply(tr: Transaction) {
    this.state = this.state.apply(tr);
    if (tr.docChanged) this.session.changed();
  }

  get json() {
    return this.state.doc.toJSON();
  }
  get text() {
    return this.state.doc.textBetween(0, this.state.doc.content.size, "|");
  }

  /** The position just after `text`. */
  after(text: string) {
    let found = -1;
    this.state.doc.descendants((node, pos) => {
      const at = node.isText ? node.text!.indexOf(text) : -1;
      if (at >= 0) found = pos + at + text.length;
    });
    expect(found, `"${text}" is in the document`).toBeGreaterThan(0);
    return found;
  }

  /** Types one character at a time, as people do. */
  type(text: string, at = this.state.doc.content.size - 1) {
    for (const [i, char] of [...text].entries()) this.apply(this.state.tr.insertText(char, at + i));
  }
  select(at: number) {
    this.state = this.state.apply(this.state.tr.setSelection(TextSelection.create(this.state.doc, at)));
  }
  async flush() {
    void this.session.flush();
    await settle(0);
  }
  leave() {
    this.server.peers.delete(this);
  }
}

const settle = (ms = 10_000) => vi.advanceTimersByTimeAsync(ms);

function expectConverged(server: Server, ...peers: Peer[]) {
  for (const peer of peers) {
    expect(peer.json).toEqual(server.content);
    expect(peer.session.version).toBe(server.version);
    expect(peer.status).toMatchObject({ unsent: false, failing: false, broken: false });
  }
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("saving", () => {
  it("waits for a pause, saves once, and says so", async () => {
    const server = new Server();
    const a = new Peer(server, "a");
    await settle(0);
    a.type("Hello");
    expect(a.status.unsent).toBe(true);
    await settle(TIMING.pause - 50);
    expect(server.saves).toBe(0);
    await settle(100);
    expect(server.saves).toBe(1);
    expectConverged(server, a);
    expect(a.text).toBe("Hello");
    expect(a.stored).toBeNull();
  });

  it("doesn't make others wait for a pause that never comes", async () => {
    const server = new Server();
    const a = new Peer(server, "a");
    for (let i = 0; i < 12; i++) {
      a.type("x");
      await settle(250);
    }
    expect(server.version).toBeGreaterThan(0);
  });

  it("has one save in flight at most, and sends what was typed meanwhile afterwards", async () => {
    const server = new Server();
    const a = new Peer(server, "a");
    let open = () => {};
    server.gate = new Promise((resolve) => (open = resolve));
    a.type("one");
    await settle(3000);
    a.type(" two");
    await settle(3000);
    expect(server.saves).toBe(1);
    open();
    await settle();
    expect(server.mostInFlight).toBe(1);
    expect(a.text).toBe("one two");
    expectConverged(server, a);
  });

  it("splits long backlogs into batches the database accepts", async () => {
    const server = new Server();
    const a = new Peer(server, "a");
    a.type("x".repeat(1201));
    await settle();
    expect(server.saves).toBe(3);
    expectConverged(server, a);
  });

  it("flush sends at once and tells whether it worked", async () => {
    const server = new Server();
    const a = new Peer(server, "a");
    a.type("now");
    const saved = a.session.flush();
    await settle(0);
    expect(await saved).toBe(true);
    server.faults = ["offline"];
    a.type("!");
    const failed = a.session.flush();
    await settle(0);
    expect(await failed).toBe(false);
    await settle();
    expectConverged(server, a);
  });
});

describe("two people at once", () => {
  async function pair(start: Json) {
    const server = new Server(start);
    const [a, b] = [new Peer(server, "a"), new Peer(server, "b")];
    await settle(0);
    return { server, a, b };
  }

  it("keeps both edits in the same paragraph", async () => {
    const { server, a, b } = await pair(docOf("The soil dries."));
    a.type(" top", a.after("The"));
    b.type(" out quickly", b.after("dries"));
    await settle();
    expect(a.text).toBe("The top soil dries out quickly.");
    expectConverged(server, a, b);
  });

  it("keeps typing in a paragraph someone else splits", async () => {
    const { server, a, b } = await pair(docOf("First part. Second part."));
    a.select(a.after("First part."));
    splitBlock(a.state, (tr) => a.apply(tr));
    b.type(" grows", b.after("Second part"));
    await settle();
    expect(a.text).toBe("First part.| Second part grows.");
    expectConverged(server, a, b);
  });

  it("keeps typing in a paragraph someone else turns into a heading", async () => {
    const { server, a, b } = await pair(docOf("Results"));
    a.select(2);
    setBlockType(paperSchema.nodes.heading, { level: 2 })(a.state, (tr) => a.apply(tr));
    b.type(" so far", b.after("Results"));
    await settle();
    expect(a.text).toBe("Results so far");
    expect(a.state.doc.firstChild!.type.name).toBe("heading");
    expectConverged(server, a, b);
  });

  it("leaves the cursor where the person is typing", async () => {
    const { a, b } = await pair(docOf("one two"));
    a.type("X", a.after("one"));
    a.select(a.after("oneX"));
    b.type("before ", 1);
    await settle();
    expect(a.state.selection.head).toBe(a.after("oneX"));
  });

  it("converges after many edits, whichever broadcasts arrive", async () => {
    for (const broadcasts of ["full", "bare", "none"] as const) {
      const { server, a, b } = await pair(docOf("alpha beta gamma", "delta epsilon"));
      server.broadcasts = broadcasts;
      for (let round = 0; round < 12; round++) {
        a.type(`a${round}`, 1 + ((round * 7) % 10));
        if (round % 4 === 1) a.apply(a.state.tr.delete(2, 6));
        await settle(round * 97);
        b.type(`b${round}`, 2 + ((round * 5) % 12));
        if (round % 5 === 2) b.apply(b.state.tr.split(5));
        await settle(round * 41);
      }
      await settle();
      if (broadcasts === "none") [a, b].forEach((peer) => peer.session.catchUp());
      await settle();
      expectConverged(server, a, b);
    }
  });

  it("offers back unsaved words when their paragraph is deleted", async () => {
    const { server, a, b } = await pair(docOf("Keep this.", "Doomed line."));
    b.type(" fresh words", b.after("Doomed line"));
    a.apply(a.state.tr.delete(a.after("Keep this.") + 1, a.state.doc.content.size));
    await a.flush();
    await settle();
    expect(b.lost).toEqual(["fresh words"]);
    expect(a.text).toBe("Keep this.");
    expect(b.stored).toBeNull();
    expectConverged(server, a, b);
  });

  it("tells the person whose deletion took someone else's saved words with it", async () => {
    const { server, a, b } = await pair(docOf("Keep this.", "Doomed line."));
    b.apply(b.state.tr.delete(b.after("Keep this.") + 1, b.state.doc.content.size)); // not sent yet
    a.type(" fresh words", a.after("Doomed line"));
    await a.flush();
    await settle();
    expect(b.removed).toEqual(["fresh words"]);
    expect([a.removed, a.lost, b.lost]).toEqual([[], [], []]);
    expect(b.text).toBe("Keep this.");
    expectConverged(server, a, b);
  });

  it("says nothing when a deletion is somewhere else", async () => {
    const { server, a, b } = await pair(docOf("One.", "Two."));
    b.apply(b.state.tr.delete(1, b.after("On")));
    a.type(" more", a.after("Two"));
    await a.flush();
    await settle();
    expect([b.removed, b.text]).toEqual([[], "e.|Two more."]);
    expectConverged(server, a, b);
  });

  it("sets refused edits aside: their words are offered back and nothing is kept", async () => {
    const { server, b } = await pair(docOf("Start."));
    server.faults = ["refused"];
    b.type(" never saved", b.after("Start"));
    await b.flush();
    expect(b.status.refused).toBeTruthy();
    b.session.setAside();
    expect(b.lost).toEqual([" never saved"]);
    expect(b.stored).toBeNull();
  });

  it("offers back only what is gone", async () => {
    const { server, a, b } = await pair(docOf("One.", "Two."));
    b.type("safe ", 1);
    b.type(" gone", b.after("Two"));
    a.apply(a.state.tr.delete(a.after("One.") + 1, a.state.doc.content.size));
    await a.flush();
    await settle();
    expect(b.lost).toEqual(["gone"]);
    expect(b.text).toBe("safe One.");
    expectConverged(server, a, b);
  });

  it("offers nothing back when the person deleted the words themselves", async () => {
    const { a, b } = await pair(docOf("Text here."));
    b.type(" oops", b.after("Text"));
    b.apply(b.state.tr.delete(b.after("Text"), b.after("Text oops")));
    a.apply(a.state.tr.delete(1, a.after("Text here.")));
    await a.flush();
    await settle();
    expect(b.lost).toEqual([]);
  });

  it("waits with outside edits while a character is half typed", async () => {
    const { server, a, b } = await pair(docOf("One."));
    b.busy = true;
    a.type("X", 1);
    await settle();
    expect(b.text).toBe("One.");
    b.busy = false;
    await settle();
    expectConverged(server, a, b);
  });
});

describe("annotations", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  const comment = (peer: Peer, words: string, id = ID) => {
    const save = vi.fn(peer.server.save);
    let answer: string | null | undefined;
    void peer.session
      .annotate({
        build(state) {
          if (anchoredPassages(state.doc, "comment").has(id)) return "done";
          const at = state.doc.textBetween(0, state.doc.content.size, "\0", "\0").indexOf(words);
          return at < 0 ? null : addAnchor(state.doc, { from: at + 1, to: at + 1 + words.length }, "comment", id);
        },
        save,
      })
      .then((result) => (answer = result));
    return { save, answer: () => answer };
  };
  const quoted = (peer: Peer, id = ID) => anchoredPassages(peer.state.doc, "comment").get(id)?.map((p) => p.text);

  it("reach everyone, and leave what others are typing alone", async () => {
    const server = new Server(docOf("Soil dries out."));
    const [student, prof] = [new Peer(server, "s"), new Peer(server, "p")];
    await settle(0);
    student.type(" slowly", student.after("dries"));
    const { answer } = comment(prof, "Soil");
    await settle(0);
    expect(answer()).toBeNull();
    expect(quoted(prof)).toEqual(["Soil"]);
    expect(student.status.unsent).toBe(true);
    await settle();
    expect(student.text).toBe("Soil dries slowly out.");
    expect(quoted(student)).toEqual(["Soil"]);
    expectConverged(server, student, prof);
  });

  it("go after the sender's own unsent edits, and keep those typed meanwhile", async () => {
    const server = new Server(docOf("One."));
    const a = new Peer(server, "a");
    await settle(0);
    a.type("Zero. ", 1);
    let open = () => {};
    const { save, answer } = comment(a, "One");
    await settle(0);
    expect(server.log.length).toBe(7); // six letters, then the mark
    expect(answer()).toBeNull();
    server.gate = new Promise((resolve) => (open = resolve));
    const second = comment(a, "Zero", ID.replace(/^1/, "2"));
    await settle(0);
    a.type("!", a.after("One"));
    open();
    await settle();
    expect(second.answer()).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
    expect(a.text).toBe("Zero. One!.");
    expectConverged(server, a);
  });

  it("move with the words when someone else was faster", async () => {
    const server = new Server(docOf("Two."));
    const a = new Peer(server, "a");
    await settle(0);
    server.broadcasts = "none";
    server.append("x", [{ stepType: "replace", from: 1, to: 1, slice: { content: [{ type: "text", text: "One. " }] } }]);
    const { save, answer } = comment(a, "Two");
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(answer()).toBeNull();
    expect(quoted(a)).toEqual(["Two"]);
    expectConverged(server, a);
  });

  it("say so when the words are gone or the server can't be reached, and can be repeated safely", async () => {
    const server = new Server(docOf("Words."));
    server.broadcasts = "none";
    const a = new Peer(server, "a");
    await settle(0);
    const gone = comment(a, "nowhere");
    await settle(0);
    expect(gone.answer()).toMatch(/deleted/);
    server.faults = ["lost answer"];
    const lost = comment(a, "Words");
    await settle(0);
    expect(lost.answer()).toMatch(/couldn't reach/);
    const again = comment(a, "Words");
    await settle();
    expect(again.answer()).toBeNull();
    expect(again.save).not.toHaveBeenCalled();
    expect(server.log).toHaveLength(1);
    expectConverged(server, a);
  });
});

describe("a bad connection", () => {
  it("doesn't duplicate edits when the answer to a save is lost", async () => {
    const server = new Server();
    server.broadcasts = "none";
    server.faults = ["lost answer"];
    const a = new Peer(server, "a");
    a.type("once");
    await settle(1100);
    expect(a.status).toMatchObject({ unsent: true, failing: true });
    a.type(" only");
    await settle();
    expect(a.text).toBe("once only");
    expectConverged(server, a);
  });

  it("recognises its own edits when they are followed by someone else's", async () => {
    const server = new Server(docOf("Start."));
    server.broadcasts = "none";
    server.faults = ["lost answer"];
    const a = new Peer(server, "a");
    a.type(" mine", a.after("Start"));
    await settle(1050);
    const b = new Peer(server, "b");
    b.type(" theirs", b.after("mine"));
    await b.flush();
    await settle();
    expect(a.text).toBe("Start mine theirs.");
    expectConverged(server, a);
  });

  it("retries more and more slowly, and at once when asked", async () => {
    const server = new Server();
    server.faults = Array(20).fill("offline");
    const a = new Peer(server, "a");
    a.type("x");
    await settle(60_000);
    expect(server.saves).toBeGreaterThan(4);
    expect(server.saves).toBeLessThan(9);
    expect(a.status).toMatchObject({ unsent: true, failing: true, kept: true });
    server.faults = [];
    a.session.catchUp();
    await settle(0);
    expectConverged(server, a);
  });

  it("gives up on a request that never ends", async () => {
    const server = new Server();
    server.gate = new Promise(() => {});
    const a = new Peer(server, "a");
    a.type("x");
    await settle(TIMING.pause + TIMING.timeout + 100);
    expect(a.status.failing).toBe(true);
    server.gate = Promise.resolve();
    await settle();
    expectConverged(server, a);
  });

  it("fetches everything it missed, beyond one page", async () => {
    const server = new Server();
    const reader = new Peer(server, "reader");
    await settle(0);
    server.broadcasts = "none";
    for (let i = 0; i < 2 * PAGE + 10; i++) server.append("w", [{ stepType: "replace", from: 1, to: 1, slice: { content: [{ type: "text", text: "x" }] } }]);
    reader.session.catchUp();
    await settle(0);
    expect(reader.text.length).toBe(2 * PAGE + 10);
    expectConverged(server, reader);
  });

  it("fetches what lies between when a broadcast was missed", async () => {
    const server = new Server(docOf("One."));
    const [a, reader] = [new Peer(server, "a"), new Peer(server, "reader")];
    await settle(0);
    server.broadcasts = "none";
    a.type("1", 1);
    await a.flush();
    await settle(0);
    expect(reader.session.version).toBe(0);
    server.broadcasts = "full";
    a.type("2", 1);
    await settle();
    expectConverged(server, a, reader);
  });

  it("stops when the server refuses, and keeps the edits", async () => {
    const server = new Server();
    server.faults = ["refused"];
    const a = new Peer(server, "a");
    a.type("x");
    await settle(60_000);
    expect(server.saves).toBe(1);
    expect(a.status.refused).toBe("No.");
    expect(a.stored?.steps).toHaveLength(1);
  });

  it("reports when the browser can't keep a copy", async () => {
    const a = new Peer(new Server(), "a");
    a.storageWorks = false;
    a.type("x");
    expect(a.session.keepNow()).toBe(false);
    expect(a.status.kept).toBe(false);
  });
});

describe("after a reload", () => {
  async function reopen(server: Server, crashed: Peer) {
    const pending = crashed.stored!;
    expect(pending).not.toBeNull();
    const opening = await openPending(server, pending, server.fetchPage);
    const peer = new Peer(server, pending.clientId, openState(opening));
    await settle();
    return peer;
  }

  it("brings back unsent edits", async () => {
    const server = new Server(docOf("Saved."));
    const a = new Peer(server, "a");
    a.type(" Unsaved", a.after("Saved."));
    await settle(TIMING.keep);
    a.leave();
    a.session.end();
    const again = await reopen(server, a);
    expect(again.text).toBe("Saved. Unsaved");
    expectConverged(server, again);
  });

  it("puts them on top of what others wrote since", async () => {
    const server = new Server();
    const writer = new Peer(server, "w");
    writer.type("Saved.");
    await settle();
    const a = new Peer(server, "a");
    a.type(" Unsaved", a.after("Saved."));
    a.leave();
    a.session.end();
    writer.type("Meanwhile. ", 1);
    await settle();
    const again = await reopen(server, a);
    expect(again.text).toBe("Meanwhile. Saved. Unsaved");
    expectConverged(server, again, writer);
  });

  it("doesn't repeat edits that had reached the server after all", async () => {
    const server = new Server();
    server.broadcasts = "none";
    server.faults = ["lost answer"];
    const a = new Peer(server, "a");
    a.type("sent");
    await settle(1010);
    a.type(" not sent");
    a.leave();
    a.session.end();
    const again = await reopen(server, a);
    expect(again.text).toBe("sent not sent");
    expectConverged(server, again);
  });

  it("works when the page itself was served from an older copy", async () => {
    const server = new Server();
    const old = { content: server.content, version: server.version };
    const a = new Peer(server, "a");
    a.type("saved");
    await settle();
    a.type(" new");
    a.session.end();
    const opening = await openPending(old, a.stored!, server.fetchPage);
    expect(openState(opening).doc.textContent).toBe("saved new");
  });

  it("refuses edits it can't read, whose text can still be shown", async () => {
    const server = new Server();
    const steps = [{ stepType: "replace", from: 90, to: 90, slice: { content: [{ type: "text", text: "my words" }] } }];
    await expect(openPending(server, { clientId: "a", version: 0, steps }, server.fetchPage)).rejects.toThrow(PaperError);
    await expect(openPending(server, { clientId: "a", version: 7, steps }, server.fetchPage)).rejects.toThrow(PaperError);
    expect(textInSteps(steps)).toBe("my words");
  });

  it("finishes sending after the editor has closed", async () => {
    const server = new Server();
    server.faults = ["offline"];
    const a = new Peer(server, "a");
    a.type("bye");
    const done = vi.fn();
    a.session.detach(done);
    await settle(0);
    expect(done).not.toHaveBeenCalled();
    await settle();
    expect(done).toHaveBeenCalledTimes(1);
    expect(a.stored).toBeNull();
    expect(parseDoc(server.content).textContent).toBe("bye");
  });
});

describe("damaged data", () => {
  it.each([
    ["nothing", null],
    ["a bare paragraph", para("x")],
    ["an unknown block", { type: "doc", content: [{ type: "image" }] }],
    ["an unknown mark", { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "blink" }] }] }] }],
    ["blocks in the wrong place", { type: "doc", content: [{ type: "listItem", content: [para("x")] }] }],
    ["a link that isn't text", { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: {} } }] }] }] }],
  ])("is recognised: %s", (_, content) => expect(() => parseDoc(content)).toThrow(PaperError));

  it.each([
    ["not a step", 5],
    ["an unknown step", { stepType: "explode" }],
    ["a step outside the text", { stepType: "replace", from: 900, to: 901 }],
    ["a step that breaks the document", { stepType: "replace", from: 0, to: 2 }],
  ])("stops the sync without touching the text: %s", async (_, step) => {
    const server = new Server(docOf("Fine."));
    const a = new Peer(server, "a");
    await settle(0);
    a.session.remote({ base_version: 0, version: 1, client_id: "x", steps: [step] });
    expect(a.status.broken).toBe(true);
    expect(a.text).toBe("Fine.");
    a.type("!", a.after("Fine."));
    await settle(60_000);
    expect(server.saves).toBe(0);
    expect(a.stored?.steps).toHaveLength(1);
  });

  it("checks a document after steps that only change attributes", () => {
    const doc = applySteps(parseDoc({ type: "doc", content: [{ type: "heading", attrs: { level: 2 } }] }), [{ stepType: "attr", pos: 0, attr: "level", value: { a: 1 } }]);
    expect(() => checkDoc(doc)).toThrow(PaperError);
  });

  it("ignores broadcasts that are malformed or about another section", () => {
    const good = { section_id: "s", base_version: 1, version: 2, client_id: "c", steps: [1] };
    expect(parseStepsMessage(good, "s")).toEqual({ base_version: 1, version: 2, client_id: "c", steps: [1] });
    expect(parseStepsMessage({ ...good, steps: null }, "s")?.steps).toBeNull();
    expect(parseStepsMessage(good, "other")).toBeNull();
    expect(parseStepsMessage({ ...good, version: "2" }, "s")).toBeNull();
    expect(parseStepsMessage("x", "s")).toBeNull();
  });
});

describe("replaying the log before an approval", () => {
  it("rebuilds the stored text from every step, whatever the order of its keys", async () => {
    const server = new Server();
    const a = new Peer(server, "a");
    a.type("x".repeat(PAGE + 300));
    setBlockType(paperSchema.nodes.heading, { level: 3 })(a.state, (tr) => a.apply(tr));
    await settle();
    const doc = await replay(server.fetchPage, server.version);
    const reordered = JSON.parse(JSON.stringify(server.content), (_, v) =>
      v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v,
    );
    expect(sameJson(doc.toJSON(), reordered)).toBe(true);
    expect(sameJson(doc.toJSON(), docOf("something else"))).toBe(false);
  });

  it("notices missing steps", async () => {
    const row = (version: number) => ({ version, step: {}, client_id: "a" });
    await expect(replay(async () => [], 3)).rejects.toThrow(PaperError);
    await expect(stepPages(async () => [row(1), row(3)], 0).next()).rejects.toThrow(PaperError);
  });
});

describe("sameJson", () => {
  it("compares values, not text", () => {
    expect(sameJson({ a: [1, null], b: "x" }, { b: "x", a: [1, null] })).toBe(true);
    for (const other of [{ a: [1], b: "x" }, { a: [1, null] }, { a: [1, null], b: "x", c: 1 }, [], null]) {
      expect(sameJson({ a: [1, null], b: "x" }, other)).toBe(false);
    }
  });
});
