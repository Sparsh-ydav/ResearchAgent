import { createClient } from "@supabase/supabase-js";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { createProjectWithStudent, newUserPage, signIn, test, uniqueEmail } from "./helpers";

const session = async (context: BrowserContext) =>
  (await context.cookies())
    .filter((c) => /auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
    .map((c) => c.value)
    .join("");

/** Ends the session at Supabase, as when it runs out. The browser still has its cookie. */
async function endSession(context: BrowserContext) {
  const { access_token } = JSON.parse(Buffer.from((await session(context)).replace("base64-", ""), "base64url").toString()) as { access_token: string };
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { error } = await admin.auth.admin.signOut(access_token, "local");
  if (error) throw error;
}

/** Signs in from a second tab, as the link in the email does. */
async function signInFromEmail(page: Page, email: string, next?: string) {
  const tab = await page.context().newPage();
  await signIn(tab, email, next);
  return tab;
}

const text = (page: Page) => page.locator(".ProseMirror");
const saved = (page: Page) => expect(page.getByTestId("save-status")).toHaveText("Saved");

async function openIntroduction(page: Page) {
  await page.getByRole("link", { name: "Introduction", exact: true }).first().click();
  await expect(page).toHaveURL(/\/paper\//);
  await text(page).click();
}

test("words typed after the session ended are saved once the same person signs in again", async ({ browser }) => {
  const { prof, student, studentEmail } = await createProjectWithStudent(browser);
  await openIntroduction(student);
  await student.keyboard.type("Before. ");
  await saved(student);
  const url = student.url();

  await endSession(student.context());
  await student.keyboard.type("After.");
  const dialog = student.getByRole("dialog", { name: "You’ve been signed out" });
  await expect(dialog).toContainText("kept in this browser");
  await expect(dialog.getByLabel("Email address")).toHaveValue(studentEmail);
  await expect(text(student)).toHaveText("Before. After.");

  // Not a real email: test addresses don't exist.
  await student.route("**/auth/send", (route) => route.fulfill({ json: { sentTo: studentEmail } }));
  await dialog.getByRole("button", { name: "Email me a sign-in link" }).click();
  const check = student.getByRole("dialog", { name: "Check your email" });
  await expect(check.getByRole("button", { name: /Send it again in \d+ s/ })).toBeVisible();

  const path = new URL(url).pathname;
  const tab = await signInFromEmail(student, studentEmail, `/login/done?next=${encodeURIComponent(path)}`);
  await expect(tab.getByText("Your page is still open in another tab.")).toBeVisible();
  await expect(student.getByRole("dialog")).toHaveCount(0);
  await saved(student);
  expect(student.url()).toBe(url);
  await expect(text(student)).toHaveText("Before. After.");

  await prof.goto(path);
  await expect(text(prof)).toHaveText("Before. After.");
});

test("nothing is saved in the name of someone else who signs in", async ({ browser }) => {
  const { prof, student, studentEmail } = await createProjectWithStudent(browser);
  await openIntroduction(student);
  await student.keyboard.type("Mine. ");
  await saved(student);

  const other = uniqueEmail("other");
  await signInFromEmail(student, other);
  const dialog = student.getByRole("dialog", { name: "Another account is signed in" });
  await expect(dialog).toContainText(other);
  await dialog.getByRole("button", { name: "Look at the page" }).click();
  await text(student).click();
  await student.keyboard.type("Still mine.");
  await expect(student.getByTestId("save-status")).toHaveText("Not saved");

  await signInFromEmail(student, studentEmail);
  await saved(student);
  await prof.goto(new URL(student.url()).pathname);
  await expect(text(prof)).toContainText("Still mine.");
});

test("signing out in one tab tells the others, and links wait for signing in again", async ({ browser }) => {
  const email = uniqueEmail("prof");
  const page = await newUserPage(browser, email);
  const tab = await page.context().newPage();
  await tab.goto("/projects");
  await tab.locator(".account-menu summary").click();
  await tab.getByRole("button", { name: "Sign out" }).click();
  await expect(tab).toHaveURL(/\/login\?out=1/);
  await expect(tab.getByText("You're signed out.")).toBeVisible();

  await expect(page.getByRole("dialog", { name: "You signed out" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/projects");
  await signIn(tab, email);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("signing out waits for edits that can't be sent", async ({ browser }) => {
  const { student } = await createProjectWithStudent(browser);
  await openIntroduction(student);
  await student.route("**/paper/**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await student.keyboard.type("Not sent yet.");
  await student.locator(".account-menu summary").click();
  await student.getByRole("button", { name: "Sign out" }).click();
  const dialog = student.getByRole("dialog", { name: "Some edits aren’t saved yet" });
  await expect(dialog).toBeVisible();

  await student.unroute("**/paper/**");
  await dialog.getByRole("button", { name: "Try to save again" }).click();
  await expect(student).toHaveURL(/\/login\?out=1/);
});

test("a file is never replaced by the sign-in page", async ({ browser }) => {
  const { prof, projectPath } = await createProjectWithStudent(browser);
  await endSession(prof.context());
  const response = await prof.goto(`${projectPath}/download?format=pdf`);
  expect(response?.status()).toBe(401);
  await expect(prof.getByRole("heading", { name: "Sign in for this file" })).toBeVisible();
});

test("the sign-in page knows who is signed in, why a link failed, and the way back", async ({ browser, page }) => {
  await page.goto("/auth/confirm?code=from-another-browser&next=%2Fprojects%3Fq%3Dsoil");
  await expect(page.getByText("That link was asked for in another browser")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("next")).toBe("/projects?q=soil");

  const email = uniqueEmail("prof");
  const signedIn = await newUserPage(browser, email);
  await signedIn.goto("/login?next=%2Faccount");
  await expect(signedIn.getByRole("main")).toContainText(email);
  await signedIn.getByRole("link", { name: "Go back to your page" }).click();
  await expect(signedIn).toHaveURL("/account");
});
