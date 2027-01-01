// Public env is inlined by Next at build time, so each var must be read by its literal name.
function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name}. Set it in .env.local, or in the settings of the host.`);
  return value;
}

export const publicEnv = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseKey: () =>
    required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  siteUrl: () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
  /** Shown on the privacy page. */
  contactEmail: () => process.env.NEXT_PUBLIC_CONTACT_EMAIL || null,
};

export const serverEnv = {
  /** Set DISABLE_INVITE_EMAILS=1 to only show invite links (used by E2E so fake addresses never get mail). */
  inviteEmailsEnabled: () => !["1", "true"].includes((process.env.DISABLE_INVITE_EMAILS ?? "").toLowerCase()),
};
