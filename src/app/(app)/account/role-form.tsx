"use client";

import { FormStatus } from "@/components/form-status";
import { RoleChoice } from "@/components/role-choice";
import { useKeptForm } from "@/components/use-kept-form";
import type { UsualRole } from "@/lib/usual-role";
import { saveRole, type RoleState } from "./actions";

export function RoleForm({ role }: { role: UsualRole | null }) {
  const { state, pending, formProps, buttonProps } = useKeptForm<RoleState>(saveRole, {});
  return (
    <form {...formProps} className="max-w-[62ch] space-y-5">
      <RoleChoice legend="You are mostly a" defaultValue={role} />
      <p>
        It decides what we show you first, and doesn&apos;t change what you can do. On each project, whoever creates it is the professor, and whoever they
        invite is the student.
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <button {...buttonProps}>{pending ? "Saving…" : "Save role"}</button>
        <FormStatus error={state.error} success={state.saved && !pending ? "Role saved." : undefined} />
      </div>
    </form>
  );
}
