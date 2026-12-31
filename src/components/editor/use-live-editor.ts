"use client";

import { useEffect, useRef, useState } from "react";
import { Editor, Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { collab } from "prosemirror-collab";
import { cleanSlice, fits, flattenTables } from "@/lib/sync/fits";
import { textInSteps } from "@/lib/sync/lost";
import { lostStore } from "@/lib/sync/lost-store";
import { openPending, openState, redo, type Opening } from "@/lib/sync/open";
import { PaperError, paperExtensions, parseDoc } from "@/lib/sync/schema";
import { SyncSession, within, type SessionOptions, type SyncStatus } from "@/lib/sync/session";
import { claimTab, finishInBackground, pendingStore, type Claim } from "@/lib/sync/tabs";
import { notes, type NoteRef } from "./notes";

type Options = Pick<SessionOptions, "fetchPage" | "save"> & {
  sectionId: string;
  userId: string;
  canEdit: boolean;
  content: unknown;
  version: number;
  attributes: Record<string, string>;
  /** How much of the top of the window the bar above the text covers. */
  barHeight(): number;
  onTooLong(): void;
  onOpenNote(note: NoteRef): void;
  onNoteShortcut(): void;
};

export type LiveEditor = {
  /** `unreadable`: the stored text can't be shown, so there is no editor that could overwrite it. */
  phase: "opening" | "restoring" | "open" | "unreadable";
  editor: Editor | null;
  session: SyncSession | null;
  status: SyncStatus | null;
};

/** Stops edits that could never be saved. Edits from the server always pass. */
function guard(canEdit: boolean, onTooLong: () => void) {
  return new Plugin({
    filterTransaction(tr, state) {
      if (!tr.docChanged || tr.getMeta("rebased") !== undefined || tr.getMeta("restored")) return true;
      if (!canEdit) return false;
      if (fits(tr, state.doc)) return true;
      onTooLong();
      return false;
    },
  });
}

/** Opens a section for editing or live reading, and keeps it in sync until the page is left. */
export function useLiveEditor(options: Options): LiveEditor {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const { sectionId, userId, canEdit } = options;
  const [live, setLive] = useState<LiveEditor>({ phase: "opening", editor: null, session: null, status: null });

  useEffect(() => {
    let left = false;
    let leave = () => {};
    const { fetchPage, save, content, version, attributes } = latest.current;
    // Straight to the browser's storage: edits are still sent after this page is left.
    const lost = lostStore(userId, sectionId);
    const onLost = (text: string) => lost.add(text);
    const onRemoved = (text: string) => lost.add(text, true);

    /** Rebuilds what a closed tab left behind, waiting for the server if need be. Null if unreadable. */
    async function reopen(pending: NonNullable<Claim["pending"]>, keep: SessionOptions["keep"]): Promise<Opening | null> {
      for (let wait = 1000; !left; wait = Math.min(wait * 2, 15_000)) {
        try {
          return await within(openPending({ content, version }, pending, fetchPage));
        } catch (error) {
          if (error instanceof PaperError) {
            onLost(textInSteps(pending.steps));
            keep(null);
            return null;
          }
          await new Promise((resolve) => setTimeout(resolve, wait));
        }
      }
      return null;
    }

    // The cursor is kept clear of the bar, which grows with its buttons and with lost words.
    const scrollThreshold = { get top() { return latest.current.barHeight() + 10; }, right: 0, bottom: 60, left: 0 };
    const scrollMargin = { get top() { return latest.current.barHeight() + 30; }, right: 0, bottom: 80, left: 0 };

    function createEditor({ doc, version, clientId, steps }: Opening) {
      const editor = new Editor({
        extensions: [
          ...paperExtensions,
          notes({ canEdit, onOpen: (note) => latest.current.onOpenNote(note), onShortcut: () => latest.current.onNoteShortcut() }),
          Extension.create({
            name: "sync",
            addProseMirrorPlugins: () => [collab({ version, clientID: clientId }), guard(canEdit, () => latest.current.onTooLong())],
          }),
        ],
        content: doc.toJSON(),
        // Readers get a cursor too, or they couldn't select text with the keyboard. guard() keeps the text as it is.
        editable: true,
        editorProps: {
          attributes,
          scrollThreshold,
          scrollMargin,
          transformPastedHTML: flattenTables,
          transformPasted: (slice, view) => cleanSlice(slice, view.state.schema),
        },
      });
      if (steps.length) editor.view.dispatch(redo(editor.state, steps));
      return editor;
    }

    /** Sends edits left behind by a second closed tab. They arrive here like anyone else's. */
    async function sendOther({ pending, release }: Claim["others"][number]) {
      const keep = pendingStore(userId, sectionId, pending.clientId);
      const opening = await reopen(pending, keep);
      if (!opening) return release();
      const state = openState(opening);
      const session = new SyncSession({ host: { state: () => state, dispatch: () => {} }, fetchPage, save, keep, onLost, onRemoved });
      finishInBackground(sectionId, session, release);
    }

    async function open() {
      let doc;
      try {
        doc = parseDoc(content);
      } catch {
        setLive({ phase: "unreadable", editor: null, session: null, status: null });
        return;
      }

      const claim: Claim = canEdit ? await claimTab(userId, sectionId) : { clientId: "reader", pending: null, others: [], release: () => {} };
      if (left) {
        claim.release();
        claim.others.forEach((other) => other.release());
        return;
      }
      const keep = canEdit ? pendingStore(userId, sectionId, claim.clientId) : () => true;
      if (claim.pending) setLive((now) => ({ ...now, phase: "restoring" }));
      const restored = claim.pending && (await reopen(claim.pending, keep));
      if (left) {
        claim.release();
        claim.others.forEach((other) => other.release());
        return;
      }

      const editor = createEditor(restored ?? { doc, version, clientId: claim.clientId, steps: [] });
      const session = new SyncSession({
        host: { state: () => editor.state, dispatch: (tr) => editor.view.dispatch(tr), busy: () => editor.view.composing },
        fetchPage,
        save,
        keep,
        onLost,
        onRemoved,
        onStatus: (status) => {
          if (status.broken && editor.isEditable) editor.setEditable(false);
          setLive((now) => ({ ...now, status }));
        },
      });
      editor.on("transaction", ({ transaction }) => {
        if (transaction.docChanged) session.changed();
      });

      const catchUp = () => session.catchUp();
      const onVisibility = () => {
        if (!document.hidden) return session.catchUp();
        session.keepNow();
        void session.flush(); // a closing tab is hidden first, and this may be its last chance to send
      };
      const onPageHide = () => session.keepNow();
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        // Leaving would strand these edits in this browser, or lose them.
        if (!session.keepNow() || (session.failing && session.pending())) event.preventDefault();
      };
      window.addEventListener("online", catchUp);
      window.addEventListener("pagehide", onPageHide);
      window.addEventListener("beforeunload", onBeforeUnload);
      document.addEventListener("visibilitychange", onVisibility);

      leave = () => {
        window.removeEventListener("online", catchUp);
        window.removeEventListener("pagehide", onPageHide);
        window.removeEventListener("beforeunload", onBeforeUnload);
        document.removeEventListener("visibilitychange", onVisibility);
        finishInBackground(sectionId, session, claim.release);
        editor.destroy();
      };
      setLive({ phase: "open", editor, session, status: null });
      session.start();
      claim.others.forEach((other) => void sendOther(other));
    }

    void open();
    return () => {
      left = true;
      leave();
    };
  }, [sectionId, userId, canEdit]);

  return live;
}
