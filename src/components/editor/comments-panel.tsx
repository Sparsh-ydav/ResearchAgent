"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { replyToThread, setThreadResolved } from "@/app/(app)/projects/[id]/paper/actions";
import { FormStatus } from "@/components/form-status";
import { UnreadBadge } from "@/components/unread";
import { MAX_COMMENT, inReadingOrder, type Thread } from "@/lib/comments";
import { formatDateTime } from "@/lib/format";
import { memberLabel, type Member } from "@/lib/sections";

const UNREACHABLE = "We couldn't reach the server. Please try again.";

type Props = {
  threads: Thread[] | null;
  failed: boolean;
  unread: Record<string, number>;
  members: Member[];
  /** Where each thread's words are. A thread that is missing here has lost them. */
  positions: Map<string, number>;
  active: string | null;
  /** The words a new comment will be about, while it is being written. */
  draft: string | null;
  onOpen(id: string | null): void;
  onShow(id: string): void;
  onRead(id: string): void;
  onChanged(): Promise<void>;
  onSubmit(body: string): Promise<string | null>;
  onCancel(): void;
};

/** All conversations about a section. */
export function CommentsPanel(props: Props) {
  const { threads, failed, unread, positions, active, draft, onSubmit, onCancel } = props;
  const [resolved, setResolved] = useState(false);
  const count = (done: boolean) => threads?.filter((t) => !!t.resolved_at === done).length ?? 0;
  // An open thread stays in view while it is resolved or reopened, so nobody loses their place.
  const shown = inReadingOrder(threads?.filter((t) => !!t.resolved_at === resolved || t.id === active) ?? [], positions);
  const news = threads?.reduce((sum, t) => sum + (unread[t.id] ?? 0), 0) ?? 0;

  return (
    <section aria-labelledby="comments-heading" className="border-t-[3px] border-ink pt-3">
      <div className="flex flex-wrap items-center gap-x-3">
        <h2 id="comments-heading" className="font-bold">
          Comments
        </h2>
        <UnreadBadge count={news} of="" />
      </div>

      {draft !== null && <Composer quote={draft} onSubmit={onSubmit} onCancel={onCancel} />}

      <div role="group" aria-label="Show comments" className="mt-1 flex gap-x-5">
        {[false, true].map((done) => (
          <button key={String(done)} type="button" aria-pressed={resolved === done} onClick={() => setResolved(done)} className="filter-tab">
            {done ? "Resolved" : "Open"} ({count(done)})
          </button>
        ))}
      </div>

      {failed && (
        <p role="alert" className="mt-2 font-bold text-red-800">
          We couldn&apos;t load the comments. Refresh to try again.
        </p>
      )}
      {!threads && !failed && <p className="mt-2 text-base">Loading comments…</p>}
      {threads && shown.length === 0 && draft === null && (
        <p className="mt-2 text-base">{resolved ? "No resolved comments." : "No open comments. Select some text and press Comment to start one."}</p>
      )}
      <ul aria-label="Comment threads" className="mt-2">
        {shown.map((thread) => (
          <ThreadItem key={thread.id} thread={thread} {...props} />
        ))}
      </ul>
    </section>
  );
}

function Quote({ text, short }: { text: string; short?: boolean }) {
  return <span className={`thread-quote ${short ? "line-clamp-2" : "max-h-40 overflow-y-auto"}`}>{text}</span>;
}

function submitOnShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) event.currentTarget.form?.requestSubmit();
}

function Composer({ quote, onSubmit, onCancel }: { quote: string; onSubmit: Props["onSubmit"]; onCancel(): void }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  return (
    <form
      noValidate
      className="my-3 border-y-2 border-ink py-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (sending) return;
        if (!body.trim()) return setError("Write a comment first.");
        setSending(true);
        setError((await onSubmit(body.trim())) ?? "");
        setSending(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
    >
      <Quote text={quote || "The words you selected were deleted."} short />
      <label htmlFor="new-comment" className="label mt-2">
        New comment
      </label>
      <textarea
        id="new-comment"
        rows={3}
        autoFocus
        maxLength={MAX_COMMENT}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={submitOnShortcut}
        className="input mt-1 text-base"
        aria-invalid={error ? true : undefined}
      />
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="submit" className="btn-primary" aria-disabled={sending}>
          {sending ? "Adding…" : "Add comment"}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <FormStatus error={error} />
    </form>
  );
}

function ThreadItem({ thread, unread, members, positions, active, onOpen, onShow, onRead, onChanged }: Props & { thread: Thread }) {
  const open = thread.id === active;
  const news = unread[thread.id] ?? 0;
  const [first, ...replies] = thread.comments;
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [sending, setSending] = useState(false);
  const item = useRef<HTMLLIElement>(null);

  // Read once it is open and really on screen, not merely loaded.
  useEffect(() => {
    if (!open || !news) return;
    let seen = false;
    const read = () => {
      if (seen && !document.hidden) onRead(thread.id);
    };
    const observer = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      read();
    });
    observer.observe(item.current!);
    document.addEventListener("visibilitychange", read);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", read);
    };
  }, [open, news, thread.id, onRead]);

  async function act(work: Promise<{ error?: string }>, message: string): Promise<boolean> {
    if (sending) return false;
    setSending(true);
    setDone("");
    const failure = await work.then((r) => r.error ?? "", () => UNREACHABLE);
    setError(failure);
    if (!failure) setDone(message);
    await onChanged();
    setSending(false);
    return !failure;
  }

  return (
    <li ref={item} data-thread={thread.id} className={`thread ${open ? "thread-open" : ""}`}>
      <button type="button" aria-expanded={open} onClick={() => onOpen(open ? null : thread.id)} className="thread-summary">
        <Quote text={thread.quoted_text} short={!open} />
        {!open && first && (
          <span className="line-clamp-2 text-base">
            <strong>{memberLabel(members, first.author_id)}:</strong> {first.body}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-3 text-base">
          {!open && replies.length > 0 && <span>{replies.length === 1 ? "1 reply" : `${replies.length} replies`}</span>}
          {thread.resolved_at && <span>Resolved{thread.resolved_by ? ` by ${memberLabel(members, thread.resolved_by)}` : ""}</span>}
          <UnreadBadge count={news} of="" />
        </span>
      </button>

      {open && (
        <div className="pb-4">
          {positions.has(thread.id) ? (
            <button type="button" className="btn-secondary text-base" onClick={() => onShow(thread.id)}>
              Show in text
            </button>
          ) : (
            <p className="text-base">These words are no longer in the text.</p>
          )}

          <ol aria-label="Comments in this thread" className="mt-1 space-y-3">
            {thread.comments.map((comment) => (
              <li key={comment.id} className="text-base">
                <p>
                  <strong className="[overflow-wrap:anywhere]">{memberLabel(members, comment.author_id)}</strong>{" "}
                  <time dateTime={comment.created_at} className="text-[15px]">
                    {formatDateTime(comment.created_at)}
                  </time>
                </p>
                <p className="whitespace-pre-line [overflow-wrap:anywhere]">{comment.body}</p>
              </li>
            ))}
          </ol>

          <form
            noValidate
            className="mt-3"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!reply.trim()) return setError("Write a reply first.");
              if (await act(replyToThread(thread.id, reply.trim()), "Reply added.")) setReply("");
            }}
          >
            {!thread.resolved_at && (
              <>
                <label htmlFor={`reply-${thread.id}`} className="label text-base">
                  Reply
                </label>
                <textarea
                  id={`reply-${thread.id}`}
                  rows={2}
                  maxLength={MAX_COMMENT}
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                  onKeyDown={submitOnShortcut}
                  className="input mt-1 text-base"
                />
              </>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-5">
              {!thread.resolved_at && (
                <button type="submit" className="btn-outline" aria-disabled={sending}>
                  Send reply
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                aria-disabled={sending}
                onClick={() => act(setThreadResolved(thread.id, !thread.resolved_at), thread.resolved_at ? "Thread reopened." : "Thread resolved.")}
              >
                {thread.resolved_at ? "Reopen" : "Resolve"}
              </button>
            </div>
          </form>
          <FormStatus error={error} success={done} />
        </div>
      )}
    </li>
  );
}
