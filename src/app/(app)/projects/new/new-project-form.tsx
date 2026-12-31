"use client";

import { createProject, type ProjectFormState } from "../actions";
import { ProjectFields } from "@/components/project-fields";
import { FormStatus } from "@/components/form-status";
import { useKeptForm } from "@/components/use-kept-form";

export function NewProjectForm() {
  const { state, pending, formProps, buttonProps } = useKeptForm<ProjectFormState>(createProject, {});
  return (
    <form {...formProps} className="space-y-5">
      <ProjectFields errors={state.errors} />
      <FormStatus error={state.error} />
      <button {...buttonProps}>{pending ? "Creating…" : "Create project"}</button>
    </form>
  );
}
