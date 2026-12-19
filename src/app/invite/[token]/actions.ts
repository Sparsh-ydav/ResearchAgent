"use server";

import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/errors";

export type AcceptState = { error?: string };

export async function acceptInvite(token: string, _prev: AcceptState): Promise<AcceptState> {
  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const { data: projectId, error } = await supabase.rpc("accept_invite", { p_token: token });
  if (error || !projectId) return { error: friendlyDbError(error, "We couldn't accept this invite. Please try again.") };

  redirect(`/projects/${projectId}`);
}
