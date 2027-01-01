import { createClient } from "@supabase/supabase-js";
import { expect, test as base, type Browser, type Page } from "@playwright/test";

/**
 * Closes the pages a test opened itself. Playwright keeps those until its browser closes, so they would
 * add up over a run, each still drawing and listening, until clicks take longer than a test may.
 */
export const test = base.extend<{ tidy: void }>({
  tidy: [
    async ({ browser }, use) => {
      await use();
      await Promise.all(browser.contexts().map((context) => context.close()));
    },
    { auto: true },
  ],
});

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("E2E tests need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (in .env.local).");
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
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Account" })).toContainText(email);
}

export async function newUserPage(browser: Browser, email: string, next?: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, email, next);
  return page;
}

/** A new project with a professor and a student who has accepted the invite, both on its page. */
export async function createProjectWithStudent(browser: Browser, title = `Project ${Date.now()}`) {
  const profEmail = uniqueEmail("prof");
  const studentEmail = uniqueEmail("student");

  const prof = await newUserPage(browser, profEmail, "/projects/new");
  await prof.getByLabel("Title").fill(title);
  await prof.getByRole("button", { name: "Create project" }).click();
  await expect(prof.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const projectPath = new URL(prof.url()).pathname;

  await prof.getByLabel("Student's email").fill(studentEmail);
  await prof.getByRole("button", { name: "Send invite" }).click();
  const invitePath = new URL(await prof.getByTestId("invite-link").inputValue()).pathname;

  const student = await newUserPage(browser, studentEmail, invitePath);
  await student.getByRole("button", { name: "Accept invitation" }).click();
  await expect(student).toHaveURL(projectPath);

  return { prof, student, profEmail, studentEmail, title, projectPath, projectId: projectPath.split("/").pop()! };
}

/** Keys that move the cursor. On a Mac, Home and End scroll the page instead. */
const mac = process.platform === "darwin";
export const TEXT_START = mac ? "Meta+ArrowUp" : "Control+Home";
export const LINE_START = mac ? "Meta+ArrowLeft" : "Home";
export const LINE_END = mac ? "Meta+ArrowRight" : "End";
export const SELECT_TO_LINE_END = mac ? "Shift+Meta+ArrowRight" : "Shift+End";
