"use server";

import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { confirmUrl, safeNextPath } from "@/lib/redirect";
import { isValidEmail, normalizeEmail } from "@/lib/validation";

export type LoginState = { error?: string; sentTo?: string };

export async function sendMagicLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = normalizeEmail(form.get("email"));
  if (!isValidEmail(email)) return { error: "Enter a valid email address." };

  const site = publicEnv.siteUrl();
  const next = safeNextPath(form.get("next") as string | null, site);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: confirmUrl(next, site), shouldCreateUser: true },
  });

  if (error) {
    if (error.status === 429) return { error: "Too many sign-in emails. Wait a minute and try again." };
    return { error: "We couldn't send the sign-in email. Please try again." };
  }
  return { sentTo: email };
}
