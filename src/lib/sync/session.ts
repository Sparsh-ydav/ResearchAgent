import { getVersion, receiveTransaction, sendableSteps } from "prosemirror-collab";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Step } from "@tiptap/pm/transform";
import type { Json } from "@/lib/database.types";
import { isObject } from "./json";
import { lostText, textInSteps } from "./lost";
import { PaperError, checkDoc, parseSteps } from "./schema";
import { stepPages, type FetchPage } from "./steps";

/** Edits the server doesn't have yet, kept in the browser until it does. */
export type Pending = { clientId: string; version: number; steps: Json[] };

export type SaveResult =
  | { status: "saved" | "conflict"; version: number }
  /** Trying again can't help. */
  | { status: "refused"; message: string }
  | { status: "failed" };

export type SyncStatus = {
  /** There are edits the server hasn't confirmed. */
  unsent: boolean;
  /** The last attempt to reach the server failed, and another will follow. */
  failing: boolean;
  /** Unsent edits are also kept in this browser, so they survive a reload. */
  kept: boolean;
  /** The server won't take these edits. */
  refused: string | null;
  /** An edit arrived that can't be read. Syncing has stopped. */
  broken: boolean;
};

/** Whatever holds the document: the editor on screen, or nothing but a state. */
export type Host = {
  state(): EditorState;
  dispatch(tr: Transaction): void;
  /** True while an outside change would disturb the person typing, as with a half-typed character. */
  busy?(): boolean;
};

/** An edit that is saved together with something else, such as a comment and the mark that anchors it. */
export type Annotation = {
  /** The steps, made on a document without unsent edits. Null if the passage is gone, "done" if an earlier try succeeded. */
  build(state: EditorState): Step[] | "done" | null;
  save(version: number, clientId: string, steps: Json[]): Promise<SaveResult>;
};

export type SessionOptions = {
  host: Host;
  fetchPage: FetchPage;
  save(version: number, clientId: string, steps: Json[]): Promise<SaveResult>;
  /** Keeps unsent edits, or forgets them when null. Returns false if that failed. */
  keep(pending: Pending | null): boolean;
  onStatus?(status: SyncStatus): void;
  onLost?(text: string): void;
  /** Words someone else had saved, that an unsent deletion here has just removed. */
  onRemoved?(text: string): void;
};

/** What save_section_steps() announces to everyone who has the project open. */
export type StepsMessage = { base_version: number; version: number; client_id: string; steps: unknown[] | null };

export const TIMING = {
  /** Save this long after the last keystroke… */
  pause: 1000,
  /** …but don't make others wait longer than this while someone keeps typing. */
  longest: 2500,
  keep: 200,
  busy: 300,
  timeout: 20_000,
  retry: [1000, 2000, 4000, 8000, 15_000, 30_000],
};

// save_section_steps() takes at most 500 steps and 2 MB at once.
const MAX_STEPS = 500;
const MAX_SIZE = 500_000;

/** ProseMirror's JSON holds objects without a prototype, which a server action can't be given. */
const plain = (step: Step): Json => JSON.parse(JSON.stringify(step.toJSON()));

/** The client id the collab plugin was made with. */
const clientIdOf = (state: EditorState) =>
  String((state.plugins.find((p) => "historyPreserveItems" in p.spec)!.spec as unknown as { config: { clientID: string } }).config.clientID);

export function within<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Timed out")), TIMING.timeout);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * Keeps one document in step with the server's log.
 *
 * All requests happen one at a time in run(). A save names the version it was made on; if the log
 * has moved on, the server refuses it, and we fetch what we missed, replay our edits on top and try
 * again. A lost answer needs no special case: the next save conflicts, and our own steps come back
 * marked with our client id, which confirms them.
 */
export class SyncSession {
  private host: Host;
  private running = false;
  private ended = false;
  private behind = true;
  private failures = 0;
  private refused: string | null = null;
  private broken = false;
  private kept = true;
  private firstEditAt: number | null = null;
  private saveAt = 0;
  private retryAt = 0;
  private wake?: ReturnType<typeof setTimeout>;
  private keepTimer?: ReturnType<typeof setTimeout>;
  private lastStatus = "";
  private settled: (() => void)[] = [];
  private annotations: (Annotation & { finish(error: string | null): void })[] = [];
  private onIdle?: () => void;

  constructor(private options: SessionOptions) {
    this.host = options.host;
  }

  /** Fetches anything missed, and sends anything left over. */
  start() {
    this.behind = true;
    this.report();
    this.plan();
  }

  /** The last attempt to reach the server failed, or it refused. */
  get failing() {
    return this.failures > 0 || this.refused !== null;
  }

  get version() {
    return getVersion(this.host.state());
  }

  private unsent(): readonly Step[] {
    return sendableSteps(this.host.state())?.steps ?? [];
  }

  /** Call after every change to the document. */
  changed() {
    if (this.ended || !this.unsent().length) return;
    const now = Date.now();
    this.firstEditAt ??= now;
    this.saveAt = Math.min(now + TIMING.pause, this.firstEditAt + TIMING.longest);
    this.keepTimer ??= setTimeout(() => this.keepNow(), TIMING.keep);
    this.report();
    this.plan();
  }

  /** The connection is new or may have dropped messages: ask what was missed. */
  catchUp() {
    this.behind = true;
    this.retry();
  }

  /** Try now instead of waiting. */
  retry() {
    this.retryAt = 0;
    this.refused = null;
    this.report();
    this.plan();
  }

  /** Someone's edit, announced by the server. Possibly ours. */
  remote(message: StepsMessage) {
    if (this.ended || this.broken) return;
    const { version } = this;
    if (message.version <= version) return;
    const { base_version: base, steps } = message;
    if (steps && base <= version && steps.length === message.version - base && !this.host.busy?.()) {
      const missed = steps.slice(version - base);
      this.receive(missed, missed.map(() => message.client_id));
      this.report();
    } else {
      this.behind = true; // announced without its steps, or we missed one before it
    }
    this.plan();
  }

  /** Sends everything now. Resolves to whether the server has it all. */
  async flush(): Promise<boolean> {
    if (this.unsent().length && !this.ended && !this.broken) {
      this.saveAt = 0;
      this.retry();
      await new Promise<void>((resolve) => this.settled.push(resolve));
    }
    return !this.unsent().length;
  }

  /**
   * Saves an annotation through the same queue as edits, after any unsent ones. The marks appear when
   * the server has them. Resolves to null, or to what went wrong; nothing is retried after that.
   */
  annotate(annotation: Annotation): Promise<string | null> {
    if (this.ended || this.broken) return Promise.resolve("This page has stopped updating. Reload it and try again.");
    return new Promise((finish) => {
      this.annotations.push({ ...annotation, finish });
      this.retry();
    });
  }

  /** Edits the server doesn't have yet. */
  pending(): Pending | null {
    const pending = sendableSteps(this.host.state());
    return pending && { clientId: String(pending.clientID), version: pending.version, steps: pending.steps.map(plain) };
  }

  /**
   * Gives up on edits the server won't take, so that work can go on from the last saved text. Hands
   * their words to `onLost`. The page has to be opened again afterwards.
   */
  setAside() {
    const pending = this.pending();
    if (pending) this.options.onLost?.(textInSteps(pending.steps));
    this.options.keep(null);
    this.ended = true;
    clearTimeout(this.wake);
    clearTimeout(this.keepTimer);
    this.settle();
  }

  /** Writes unsent edits to the browser's storage, or clears them if there are none. Returns false if that failed. */
  keepNow(): boolean {
    clearTimeout(this.keepTimer);
    this.keepTimer = undefined;
    if (this.ended) return this.kept;
    this.kept = this.options.keep(this.pending());
    this.report();
    return this.kept;
  }

  /** The editor is closing. Carry on without it until everything is sent, then call `done`. */
  detach(done: () => void) {
    let state = this.host.state();
    this.host = { state: () => state, dispatch: (tr) => void (state = state.apply(tr)) };
    this.options = { ...this.options, onStatus: undefined };
    this.onIdle = done;
    if (!this.unsent().length) return this.end();
    this.saveAt = 0;
    this.keepNow();
    this.plan();
  }

  /** Stops at once. Unsent edits stay in the browser's storage. */
  end() {
    if (this.ended) return;
    this.keepNow();
    this.ended = true;
    clearTimeout(this.wake);
    this.settle();
    this.onIdle?.();
  }

  private settle(problem = "This page has stopped updating. Reload it and try again.") {
    this.settled.splice(0).forEach((resolve) => resolve());
    this.annotations.splice(0).forEach(({ finish }) => finish(problem));
  }

  private report() {
    const status: SyncStatus = {
      unsent: this.unsent().length > 0,
      failing: this.failures > 0,
      kept: this.kept,
      refused: this.refused,
      broken: this.broken,
    };
    const key = JSON.stringify(status);
    if (key === this.lastStatus) return;
    this.lastStatus = key;
    this.options.onStatus?.(status);
  }

  /** Sets the one timer to the next moment there is something to do. */
  private plan() {
    clearTimeout(this.wake);
    if (this.running || this.ended) return;
    const sendable = this.unsent().length > 0 && !this.refused;
    if (this.broken || (!this.behind && !sendable && !this.annotations.length)) {
      this.settle();
      if (this.onIdle) this.end();
      return;
    }
    const due = Math.max(this.retryAt, this.behind || this.annotations.length ? 0 : this.saveAt);
    this.wake = setTimeout(() => void this.run(), Math.max(0, due - Date.now()));
  }

  private async run() {
    this.running = true;
    try {
      while (!this.ended && !this.broken) {
        if (this.behind) {
          if (this.host.busy?.()) {
            this.retryAt = Date.now() + TIMING.busy;
            break;
          }
          await this.pull();
        } else if (this.annotations.length && this.refused) {
          this.annotations.splice(0).forEach(({ finish }) => finish("Your latest edits couldn't be saved, so this wasn't either."));
        } else if (this.unsent().length && !this.refused && (this.annotations.length || Date.now() >= this.saveAt)) {
          await this.saveBatch();
        } else if (this.annotations.length) {
          await this.saveAnnotation();
        } else break;
      }
    } catch (error) {
      if (error instanceof PaperError) this.broken = true;
      else this.fail();
    }
    this.running = false;
    this.report();
    this.plan();
  }

  private fail() {
    const wait = TIMING.retry[Math.min(this.failures, TIMING.retry.length - 1)];
    this.failures++;
    this.retryAt = Date.now() + wait * (0.8 + Math.random() * 0.4);
    this.behind = true; // whatever we sent may have arrived
    this.settle("We couldn't reach the server. Please try again.");
  }

  private async pull() {
    this.behind = false;
    const pages = stepPages(this.options.fetchPage, this.version);
    for (;;) {
      const page = await within(pages.next());
      if (page.done || this.ended || this.broken) break;
      if (this.host.busy?.()) {
        this.behind = true; // the loop in run() waits, then asks again
        return;
      }
      const missed = page.value.filter((row) => row.version > this.version); // some may have been announced meanwhile
      this.receive(missed.map((row) => row.step), missed.map((row) => row.client_id));
    }
    if (!this.unsent().length) this.failures = 0; // otherwise only a save proves that saving works
    this.report();
  }

  private async catchUpTo(version: number) {
    if (this.version >= version) return; // the missing steps were announced meanwhile
    await this.pull();
    if (this.version < version && !this.behind) throw new Error("Steps not available yet");
  }

  private async saveBatch() {
    const { version } = this;
    const all = this.unsent();
    const steps: Json[] = [];
    for (let size = 0; steps.length < Math.min(all.length, MAX_STEPS); ) {
      const step = plain(all[steps.length]);
      size += JSON.stringify(step).length;
      if (steps.length && size > MAX_SIZE) break;
      steps.push(step);
    }
    const clientId = clientIdOf(this.host.state());

    // Keep them first: if this tab dies before the answer, the next one must know what was sent.
    this.keepNow();
    this.firstEditAt = null;

    const result = await within(this.options.save(version, clientId, steps));
    if (this.ended) return;
    if (result.status === "failed") throw new Error("Save failed");
    if (result.status === "refused") {
      this.refused = result.message;
      return;
    }
    if (result.version < version) throw new PaperError("The server has an older version");
    if (result.status === "conflict") return this.catchUpTo(result.version);
    if (this.version === version) this.receive(steps, steps.map(() => clientId));
    else if (this.version < result.version) this.behind = true;
    this.failures = 0;
    this.report();
  }

  /** Runs with no unsent edits. Anything typed while the server answers is replayed on top of the result. */
  private async saveAnnotation() {
    const { version } = this;
    const [annotation] = this.annotations;
    const steps = annotation.build(this.host.state());
    const finish = (error: string | null) => {
      this.annotations = this.annotations.filter((a) => a !== annotation);
      annotation.finish(error);
    };
    if (!steps) return finish("That text was deleted. Select some other text.");
    if (steps === "done") return finish(null);

    // Not our own client id, which would confirm edits typed meanwhile.
    const sender = `${clientIdOf(this.host.state())}+`;
    const json = steps.map(plain);
    const result = await within(annotation.save(version, sender, json));
    if (this.ended) return;
    if (result.status === "failed") throw new Error("Save failed");
    if (result.status === "refused") return finish(result.message);
    if (result.status === "conflict") return this.catchUpTo(result.version);
    if (this.version === version && result.version === version + json.length && !this.host.busy?.()) this.receive(json, json.map(() => sender));
    else if (this.version < result.version) this.behind = true;
    finish(null);
  }

  /** Applies steps that follow our version, and replays unsent edits on top. */
  private receive(steps: unknown[], clientIds: string[]) {
    if (!steps.length) return;
    try {
      const state = this.host.state();
      const { clientID, steps: unsent } = sendableSteps(state) ?? { clientID: null, steps: [] };
      // Only edits we still hold can be confirmed; anything past them must be applied, whoever sent it.
      const senders = clientIds.map((id, i) => (i < unsent.length ? id : ""));
      const tr = receiveTransaction(state, parseSteps(steps, state.schema), senders, { mapSelectionBackward: true });
      const theirs = senders.findIndex((id) => id !== clientID);
      let lost = "";
      let removed = "";
      if (tr.docChanged) {
        checkDoc(tr.doc);
        const waiting = unsent.slice(theirs);
        const left = (tr.getMeta("collab$") as { unconfirmed: unknown[] }).unconfirmed.length;
        if (left < waiting.length) lost = lostText(state.doc, waiting, tr.mapping);
        // The transaction takes our edits off, adds theirs, and puts ours back. Did ours remove any of theirs?
        const theirsEnd = waiting.length + steps.length - (theirs < 0 ? steps.length : theirs);
        if (tr.steps.length > theirsEnd) removed = lostText(tr.docs[theirsEnd], tr.steps.slice(waiting.length, theirsEnd), tr.mapping.slice(theirsEnd));
      }
      this.host.dispatch(tr);
      if (lost) this.options.onLost?.(lost);
      if (removed) this.options.onRemoved?.(removed);
      this.keepTimer ??= setTimeout(() => this.keepNow(), 0);
    } catch {
      this.broken = true;
      this.settle();
    }
  }
}

/** Reads a `steps` broadcast. Returns null if it isn't one, or is for another section. */
export function parseStepsMessage(payload: unknown, sectionId: string): StepsMessage | null {
  if (!isObject(payload) || payload.section_id !== sectionId) return null;
  const { base_version, version, client_id, steps } = payload;
  if (typeof base_version !== "number" || typeof version !== "number" || typeof client_id !== "string") return null;
  return { base_version, version, client_id, steps: Array.isArray(steps) ? steps : null };
}
