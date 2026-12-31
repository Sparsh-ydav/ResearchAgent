"use client";

import { useRouter } from "next/navigation";
import { useProjectChannel } from "@/components/editor/use-project-channel";
import { isObject } from "@/lib/sync/json";

/** Reloads the page when a version of this section is saved. */
export function LiveVersions({ projectId, sectionId }: { projectId: string; sectionId: string }) {
  const router = useRouter();
  useProjectChannel(projectId, {
    onEvent(event, payload) {
      if (event === "versions" && isObject(payload) && payload.section_id === sectionId) router.refresh();
    },
    onJoined: () => router.refresh(),
  });
  return null;
}
