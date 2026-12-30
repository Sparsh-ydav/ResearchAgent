"use client";

import { useActionState } from "react";
import { updateProject, type ProjectFormState } from "../actions";
import { ProjectFields } from "@/components/project-fields";
import { FormStatus } from "@/components/form-status";
import type { CitationStyleEnum } from "@/lib/database.types";

type Props = {
  projectId: string;
  defaults: { title: string; description: string; deadline: string | null; citation_style: CitationStyleEnum };
};

export function SettingsForm({ projectId, defaults }: Props) {
  const [state, action, pending] = useActionState<ProjectFormState, FormData>(
    updateProject.bind(null, projectId),
    {},
  );
  return (
    <form action={action} className="space-y-5" noValidate aria-labelledby="settings-heading">
      <ProjectFields defaults={defaults} errors={state.errors} />
      <FormStatus error={state.error} success={state.saved ? "Settings saved." : undefined} />
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </button>
    </form>
  );
}
