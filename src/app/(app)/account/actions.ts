"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { friendlyDbError } from "@/lib/errors";
import { parseProfileInput, type ProfileInput } from "@/lib/profile";
import { deleteFiles } from "@/lib/supabase/files";
import { getUser } from "@/lib/supabase/server";
import { isSessionCookie } from "@/lib/supabase/session";
import { parseRole } from "@/lib/usual-role";
import type { FieldErrors } from "@/lib/validation";

const EXPIRED = "Your session has expired. Sign in again.";

export type ProfileState = { error?: string; fields?: FieldErrors<ProfileInput>; saved?: boolean };

export async function saveProfile(_previous: ProfileState, form: FormData): Promise<ProfileState> {
  const parsed = parseProfileInput(form);
  if (!parsed.ok) return { fields: parsed.errors };
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { name, affiliation, field, bio, website, orcid } = parsed.value;
  const { error } = await supabase.rpc("update_profile", { p_name: name, p_affiliation: affiliation, p_field: field, p_bio: bio, p_website: website, p_orcid: orcid });
  if (error) return { error: friendlyDbError(error, "We couldn't save your profile. Please try again.") };
  revalidatePath("/", "layout");
  return { saved: true };
}

export type RoleState = { error?: string; saved?: boolean };

export async function saveRole(_previous: RoleState, form: FormData): Promise<RoleState> {
  const role = parseRole(form.get("role"));
  if (!role) return { error: "Choose student or professor." };
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { error } = await supabase.auth.updateUser({ data: { usual_role: role } });
  if (error) return { error: "We couldn't save that. Please try again." };
  revalidatePath("/", "layout");
  return { saved: true };
}

export type CloseState = { error?: string };

/** For good: see close_my_account() for what goes and what stays. */
export async function closeAccount(_previous: CloseState, form: FormData): Promise<CloseState> {
  if (String(form.get("confirm") ?? "").trim().toLowerCase() !== "close") return { error: "Type the word “close” to confirm." };
  const { supabase, user } = await getUser();
  if (!user) return { error: EXPIRED };
  const { data: files, error } = await supabase.rpc("close_my_account");
  if (error) return { error: friendlyDbError(error, "We couldn't close your account. Nothing has changed. Please try again.") };
  await deleteFiles(files ?? []);
  // The session went with the account, so there is nothing left to tell Supabase: only this browser's key.
  const jar = await cookies();
  jar.getAll().filter((c) => isSessionCookie(c.name)).forEach((c) => jar.set(c.name, "", { path: "/", maxAge: 0 }));
  redirect("/login?closed=1");
}
