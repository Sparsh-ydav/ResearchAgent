import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Viewer } from "@/lib/sections";

export type ChannelHandlers = {
  /** One of EVENTS. */
  onEvent(event: string, payload: unknown): void;
  /** Joined, for the first time or again. Broadcasts sent before this moment were missed. */
  onJoined(): void;
  onDropped?(): void;
  onPresence?(state: Record<string, unknown>): void;
};

/** What the database announces. */
const EVENTS = ["steps", "sections", "sources", "comments", "suggestions", "versions", "members", "project"];

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Listens to a project's private topic, and announces `here` while open. Returns a function that leaves. */
export function openProjectChannel(client: () => Promise<SupabaseClient<Database>>, projectId: string, handlers: ChannelHandlers, here?: Viewer): () => void {
  const topic = `project:${projectId}`;
  let leave = () => {};
  let closed = false;

  async function open(): Promise<void> {
    if (closed) return;
    const supabase = await client();
    await supabase.realtime.setAuth();
    if (closed) return;

    const mine = supabase.channel(topic, { config: { private: true } });
    leave = () => void supabase.removeChannel(mine);
    for (const event of EVENTS) {
      mine.on("broadcast", { event }, ({ payload }) => handlers.onEvent(event, payload));
    }
    mine.on("presence", { event: "sync" }, () => handlers.onPresence?.(mine.presenceState()));
    mine.subscribe((status) => {
      if (closed) return;
      if (status === "SUBSCRIBED") {
        if (here) void mine.track(here);
        handlers.onJoined();
        return;
      }
      handlers.onDropped?.();
      // The client rejoins by itself after errors, but not once the server has closed the channel.
      if (status === "CLOSED") void pause(2000).then(open);
    });
  }

  void open().catch(() => handlers.onDropped?.());
  return () => {
    closed = true;
    leave();
  };
}
