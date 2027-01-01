import { expect, type Page } from "@playwright/test";
import { newUserPage, signIn, test, uniqueEmail } from "./helpers";

const student = (page: Page) => page.getByRole("radio", { name: /^Student/ });
const professor = (page: Page) => page.getByRole("radio", { name: /^Professor/ });

test("signing in asks whether someone is a student or a professor", async ({ page }) => {
  await page.goto("/login");
  const sent = page.waitForRequest((r) => r.url().endsWith("/auth/send"));
  await page.getByLabel("Email address").fill(uniqueEmail("role"));
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText("Choose student or professor.")).toBeVisible();
  await expect(student(page)).toBeFocused();

  await student(page).check();
  await expect(page.getByText("Choose student or professor.")).toBeHidden();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  expect((await sent).postData()).toContain("student");
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  // The link, opened in the same browser.
  await signIn(page, uniqueEmail("role"));
  await expect(page.getByText("Waiting for your professor’s invite.")).toBeVisible();
  await page.goto("/account");
  await expect(student(page)).toBeChecked();

  await professor(page).check();
  await page.getByRole("button", { name: "Save role" }).click();
  await expect(page.getByText("Role saved.")).toBeVisible();
  await page.goto("/projects");
  await expect(page.getByText("Nothing here to defend yet.")).toBeVisible();
});

test("the answer gives no rights", async ({ browser }) => {
  const page = await newUserPage(browser, uniqueEmail("rights"), "/account");
  await student(page).check();
  await page.getByRole("button", { name: "Save role" }).click();
  await expect(page.getByText("Role saved.")).toBeVisible();
  await page.goto("/projects/new");
  await page.getByLabel("Title").fill("Mine");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByText("You are the professor")).toBeVisible();
});

test("a visitor tries writing as a student, and throws it away", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Try as a student (guest)" }).first().click();
  await expect(page.getByText("You are the student")).toBeVisible();
  await expect(page.getByText("This is a practice project.")).toBeVisible();
  await expect(page.getByTestId("members")).toContainText("Sample professor");
  await expect(page.getByTestId("members")).toContainText("made up, for practice");
  const project = new URL(page.url()).pathname;

  await page.getByRole("link", { name: "Introduction" }).first().click();
  const text = page.getByRole("textbox", { name: "Introduction, text" });
  await text.click();
  await page.keyboard.type("Turing asked whether a machine can think.");
  await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();

  // The text is in the page itself, before any script has run.
  await expect.poll(async () => (await page.request.get(page.url())).text()).toContain("Turing asked whether a machine can think.");

  // Coming back leads to the same project.
  await page.goto("/practice");
  await expect(page).toHaveURL(project);
  await page.goto("/projects");
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1);

  await page.goto(`${project}/settings`);
  await page.getByRole("button", { name: "Delete this practice project" }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByText("Your practice project is gone.")).toBeVisible();
  await expect(page.getByText("Waiting for your professor’s invite.")).toBeVisible();
  expect((await page.goto(project))?.status()).toBe(404);
});

test("a click is answered at once, and links ask for nothing ahead", async ({ page }) => {
  await page.goto("/practice");
  await expect(page.getByText("You are the student")).toBeVisible();
  let ahead = 0;
  page.on("request", (r) => void (r.headers()["next-router-prefetch"] && r.url().includes("/projects") && ahead++));
  await page.route(/\/sources\?_rsc/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Sources" }).click();
  await expect(page.locator(".on-its-way")).toBeVisible({ timeout: 1000 });
  await expect(page).toHaveURL(/sources$/);
  await expect(page.locator(".on-its-way")).toHaveCount(0);
  expect(ahead).toBe(0);
});
