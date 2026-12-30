"use client";

import { useActionState } from "react";
import { createProject, type ProjectFormState } from "../actions";
import { ProjectFields } from "@/components/project-fields";
import { FormStatus } from "@/components/form-status";

export function NewProjectForm() {
  const [state, action, pending] = useActionState<ProjectFormState, FormData>(createProject, {});
  return (
    <form action={action} className="space-y-5" noValidate>
      <ProjectFields errors={state.errors} />
      <FormStatus error={state.error} />
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Create project"}
      </button>
    </form>
  );
}
