import { ConfirmDialog } from "@/components/confirm-dialog";
import { deleteProject, endPractice, removeMember } from "@/app/(app)/projects/actions";

type Common = { projectId: string; title: string; label?: string; className?: string };

/** Hides a project from everyone. With a student on it, the professor types the title first. */
export function DeleteProject({ projectId, title, student, label, className }: Common & { student: boolean }) {
  return (
    <ConfirmDialog
      button={label ? "Delete" : "Delete this project"}
      label={label}
      className={className}
      title="Delete this project?"
      confirm="Delete project"
      pendingText="Deleting…"
      cancel="Keep it"
      typed={student ? title : undefined}
      action={deleteProject.bind(null, projectId)}
    >
      {!student && <p className="font-bold [overflow-wrap:anywhere]">{title}</p>}
      <p>It disappears for {student ? "you and everyone else on it" : "you"}, and invites that haven&apos;t been used stop working.</p>
      <p>Nothing is destroyed. The paper, its sources and its record are kept, and you can restore the project at any time.</p>
    </ConfirmDialog>
  );
}

export function LeaveProject({ projectId, title, userId, label, className }: Common & { userId: string }) {
  return (
    <ConfirmDialog
      button={label ? "Leave" : "Leave this project"}
      label={label}
      className={className}
      title="Leave this project?"
      confirm="Leave project"
      pendingText="Leaving…"
      cancel="Stay"
      action={removeMember.bind(null, projectId, userId, true)}
    >
      <p className="font-bold [overflow-wrap:anywhere]">{title}</p>
      <p>You can no longer open the paper, its sources or its comments. To come back, you need a new invite from your professor.</p>
      <p>What you wrote stays in the paper, with your name beside it in the record.</p>
    </ConfirmDialog>
  );
}

/** A practice project belongs to its student alone, so it can go for good. */
export function EndPractice({ projectId, title, label, className }: Common) {
  return (
    <ConfirmDialog
      button={label ? "Delete" : "Delete this practice project"}
      label={label}
      className={className}
      title="Delete this practice project?"
      confirm="Delete for good"
      pendingText="Deleting…"
      cancel="Keep it"
      action={endPractice.bind(null, projectId)}
    >
      <p className="font-bold [overflow-wrap:anywhere]">{title}</p>
      <p>Everything you wrote in it is removed. This can&apos;t be undone, but you can start a new one at any time.</p>
    </ConfirmDialog>
  );
}

export function RemoveMember({ projectId, userId, name }: { projectId: string; userId: string; name: string }) {
  return (
    <ConfirmDialog
      button="Remove"
      label={`Remove ${name}`}
      title={`Remove ${name}?`}
      confirm="Remove from project"
      pendingText="Removing…"
      cancel="Keep them"
      action={removeMember.bind(null, projectId, userId, false)}
    >
      <p>They can no longer open the paper, its sources or its comments. To bring them back, invite them again.</p>
      <p>What they wrote stays in the paper, with their name beside it in the record.</p>
    </ConfirmDialog>
  );
}
