"use client";

import { updateProject, type ProjectFormState } from "../actions";
import { ProjectFields } from "@/components/project-fields";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";
import type { CitationStyleEnum } from "@/lib/database.types";

type Props = {
  projectId: string;
  defaults: { title: string; description: string; deadline: string | null; citation_style: CitationStyleEnum };
};

export function SettingsForm({ projectId, defaults }: Props) {
  const { state, pending, formProps, buttonProps } = useKeptForm<ProjectFormState>(updateProject.bind(null, projectId), {});
  return (
    <form {...formProps} className="space-y-5" aria-labelledby="settings-heading">
      <input type="hidden" name="deadline_was" value={defaults.deadline ?? ""} />
      <ProjectFields defaults={defaults} errors={state.errors} />
      <FormStatus error={state.error} success={state.saved ? "Settings saved." : undefined} />
      <button {...buttonProps}>{pending ? "Saving…" : "Save settings"}</button>
    </form>
  );
}
