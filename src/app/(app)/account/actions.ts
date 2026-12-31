"use server";

import { revalidatePath } from "next/cache";
import { friendlyDbError } from "@/lib/errors";
import { getUser } from "@/lib/supabase/server";

export type NameState = { error?: string; saved?: boolean };

export async function saveName(_previous: NameState, form: FormData): Promise<NameState> {
  const { supabase, user } = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  const { error } = await supabase.rpc("set_display_name", { p_name: String(form.get("name") ?? "") });
  if (error) return { error: friendlyDbError(error, "We couldn't save your name. Please try again.") };
  revalidatePath("/", "layout");
  return { saved: true };
}
