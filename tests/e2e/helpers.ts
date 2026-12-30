import { createClient } from "@supabase/supabase-js";
import { expect, type Browser, type Page } from "@playwright/test";

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("E2E tests need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (see .env.example).");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** A fresh address per test run, so tests never depend on seed data or each other. */
export function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@e2e.researchmate.test`;
}

/**
 * Signs `email` in through the real /auth/confirm route using a server-minted magic link. This is
 * the same token the emailed link carries; we skip only the mailbox.
 */
export async function signIn(page: Page, email: string, next = "/projects") {
  const sb = admin();
  const { error: createError } = await sb.auth.admin.createUser({ email, email_confirm: true });
  if (createError && !/already|registered|exists/i.test(createError.message)) throw createError;

  const { data, error } = await sb.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;

  const url = `/auth/confirm?token_hash=${data.properties.hashed_token}&type=email&next=${encodeURIComponent(next)}`;
  await page.goto(url);
  await expect(page.getByRole("navigation", { name: "Account" })).toContainText(email);
}

export async function newUserPage(browser: Browser, email: string, next?: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, email, next);
  return page;
}
