"use server";

import { friendlyDbError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseContactInput, type ContactInput, type FieldErrors } from "@/lib/validation";

export type ContactState = { errors?: FieldErrors<ContactInput>; error?: string; /** Where an answer will go. */ sentFrom?: string };

const FAILED = "We couldn't send your message. What you wrote is still here. Please try again in a moment.";

/** Anyone can write, signed in or not. The database limits how many messages it takes in a day. */
export async function sendContactMessage(_prev: ContactState, form: FormData): Promise<ContactState> {
  const parsed = parseContactInput(form);
  if (!parsed.ok) return { errors: parsed.errors };
  const { name, email, message } = parsed.value;
  try {
    const { error } = await createAdminClient().rpc("send_contact_message", { p_name: name, p_email: email, p_message: message });
    if (!error) return { sentFrom: email };
    console.error("Couldn't store a contact message:", error.message);
    return { error: friendlyDbError(error, FAILED) };
  } catch (reason) {
    console.error("Couldn't store a contact message:", reason instanceof Error ? reason.message : reason);
    return { error: FAILED };
  }
}
