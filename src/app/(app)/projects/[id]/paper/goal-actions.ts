"use server";

import { friendlyDbError } from "@/lib/errors";
import { MAX_GOAL } from "@/lib/guides";
import { getUser } from "@/lib/supabase/server";

/** Sets a section's word goal. `null` removes it. */
export async function setWordGoal(sectionId: string, goal: number | null): Promise<{ error?: string }> {
  if (goal !== null && !(Number.isInteger(goal) && goal >= 1 && goal <= MAX_GOAL)) return { error: "Enter a whole number from 1 to 100,000." };
  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  const { error } = await supabase.rpc("set_word_goal", { p_section_id: sectionId, p_goal: goal });
  return error ? { error: friendlyDbError(error, "We couldn't change the goal. Please try again.") } : {};
}
