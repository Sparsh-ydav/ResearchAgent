import type { Database } from "@/lib/database.types";
import { formatDate } from "@/lib/format";
import { CancelInvite } from "./cancel-invite";

type Invite = Pick<Database["public"]["Tables"]["invites"]["Row"], "id" | "email" | "created_at" | "expires_at" | "accepted_at" | "cancelled_at">;

function status(i: Invite) {
  if (i.cancelled_at) return "Cancelled";
  if (i.accepted_at) return "Accepted";
  if (new Date(i.expires_at) <= new Date()) return "Expired";
  return `Pending until ${formatDate(i.expires_at)}`;
}

export function InviteList({ projectId, invites }: { projectId: string; invites: Invite[] | null }) {
  if (!invites?.length) return null;
  return (
    <div className="mt-9 overflow-x-auto">
      <table className="w-full border-y-[3px] border-ink text-left text-base">
        <caption className="sr-only">Invites sent for this project</caption>
        <thead className="border-b-2 border-ink">
          <tr>
            <th scope="col" className="py-2 pr-6 font-bold">Email</th>
            <th scope="col" className="py-2 pr-6 font-bold max-sm:hidden">Sent</th>
            <th scope="col" className="py-2 font-bold">Status</th>
          </tr>
        </thead>
        <tbody>
          {invites.map((i) => (
            <tr key={i.id} className="align-top">
              <td className="min-w-32 py-2.5 pr-6 [overflow-wrap:anywhere]">{i.email}</td>
              <td className="whitespace-nowrap py-2.5 pr-6 max-sm:hidden">{formatDate(i.created_at)}</td>
              <td className="py-2.5">
                {status(i)}
                {status(i).startsWith("Pending") && (
                  <span className="block">
                    <CancelInvite projectId={projectId} inviteId={i.id} email={i.email} />
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
