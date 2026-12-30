"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

/** Reloads the list when anyone on the project adds or reviews a source. */
export function LiveSources({ projectId }: { projectId: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    const topic = `project:${projectId}`;
    let channel: RealtimeChannel | undefined;
    let left = false;

    (async () => {
      await supabase.realtime.setAuth();
      // Another screen may still be leaving this topic, and one client can't hold it twice.
      const old = supabase.getChannels().find((c) => c.topic === `realtime:${topic}`);
      if (old) await supabase.removeChannel(old);
      if (left) return;
      channel = supabase
        .channel(topic, { config: { private: true } })
        .on("broadcast", { event: "sources" }, () => router.refresh())
        // Also on (re)connecting, for changes made while this page wasn't listening.
        .subscribe((status) => {
          if (status === "SUBSCRIBED" && !left) router.refresh();
        });
    })().catch((error) => console.error("Live updates are unavailable:", error));

    return () => {
      left = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [projectId, router]);

  return null;
}
