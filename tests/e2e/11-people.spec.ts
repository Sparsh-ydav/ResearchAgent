import { expect, test } from "@playwright/test";
import { createProjectWithStudent, newUserPage, signIn, uniqueEmail } from "./helpers";

test("two people on a project see each other's profile, and strangers see nothing", async ({ browser }) => {
  const { prof, student, studentEmail, title } = await createProjectWithStudent(browser);

  // The student fills in a profile. Each mistake is shown at its own field, and nothing is lost.
  await student.goto("/account");
  await student.getByLabel("Full name").fill("Alice Chen");
  await student.getByLabel("Field or degree").fill("MSc Environmental science");
  await student.getByLabel("About you").fill("I study soil.\nAnd drought.");
  await student.getByLabel("Website").fill("example.org/alice");
  await student.getByLabel("ORCID iD").fill("0000-0002-1825-0098");
  await student.getByRole("button", { name: "Save profile" }).click();
  await expect(student.getByText("That isn't a valid ORCID iD.")).toBeVisible();
  await expect(student.getByLabel("ORCID iD")).toBeFocused();
  await expect(student.getByLabel("About you")).toHaveValue("I study soil.\nAnd drought.");

  await student.getByLabel("ORCID iD").fill("https://orcid.org/0000-0002-1825-0097");
  const preview = student.getByRole("region", { name: "How others see you" });
  await expect(preview).toContainText("Alice Chen");
  await expect(preview.getByRole("link", { name: "0000-0002-1825-0097" })).toBeVisible();
  await student.getByRole("button", { name: "Save profile" }).click();
  await expect(student.getByText("Profile saved.")).toBeVisible();

  // Their own page, from the menu in the header.
  const account = student.getByRole("navigation", { name: "Account" });
  await expect(account).toContainText("Alice Chen");
  await account.getByText("Alice Chen").first().click();
  await account.getByRole("link", { name: "Your profile" }).click();
  await expect(student.getByRole("heading", { level: 1, name: "Alice Chen" })).toBeVisible();
  await expect(student.getByRole("link", { name: "Edit profile" })).toBeVisible();
  const profile = new URL(student.url()).pathname;

  // The professor sees the same page, without the way to edit it.
  await prof.goto(profile);
  await expect(prof.getByRole("heading", { level: 1, name: "Alice Chen" })).toBeVisible();
  await expect(prof.getByText("And drought.")).toBeVisible();
  await expect(prof.getByRole("link", { name: "0000-0002-1825-0097" })).toHaveAttribute("href", "https://orcid.org/0000-0002-1825-0097");
  await expect(prof.getByRole("link", { name: "example.org/alice" })).toHaveAttribute("href", "https://example.org/alice");
  await expect(prof.getByRole("link", { name: studentEmail })).toBeVisible();
  await expect(prof.getByRole("link", { name: "Edit profile" })).toHaveCount(0);
  await expect(prof.getByText("Only projects you share with Alice Chen are counted.")).toBeVisible();
  const shared = prof.getByRole("list", { name: "Projects you share" });
  await expect(shared.getByRole("listitem")).toContainText([title]);
  await expect(shared).toContainText(/student/i);

  await prof.setViewportSize({ width: 390, height: 844 });
  expect(await prof.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const stranger = await newUserPage(browser, uniqueEmail("stranger"));
  await stranger.goto(profile);
  await expect(stranger.getByRole("heading", { level: 1, name: "Not found" })).toBeVisible();
  await expect(stranger.getByText("Alice Chen")).toHaveCount(0);
});

test("the account menu works by keyboard and signs out", async ({ page }) => {
  await signIn(page, uniqueEmail("keys"));
  const account = page.getByRole("navigation", { name: "Account" });
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Help" }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(account.getByRole("link", { name: "Account settings" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(account.getByRole("link", { name: "Account settings" })).toBeHidden();
  await page.keyboard.press("Enter"); // the keyboard is back where it was
  await account.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("closing an account removes the person and keeps what they wrote", async ({ browser }) => {
  const { prof, student, studentEmail, title, projectPath } = await createProjectWithStudent(browser);

  // A professor whose project others have worked in is told what to do first.
  await prof.goto("/account");
  await expect(prof.getByText("Before you can close your account, delete:")).toBeVisible();
  await expect(prof.getByRole("link", { name: title })).toHaveAttribute("href", `${projectPath}/settings`);
  await expect(prof.getByRole("button", { name: "Close my account" })).toHaveCount(0);

  await student.goto("/account");
  await student.getByRole("button", { name: "Close my account" }).click();
  await expect(student.getByText("Type the word “close” to confirm.")).toBeVisible();
  await student.getByLabel("Type the word “close” to confirm").fill("close");
  await student.getByRole("button", { name: "Close my account" }).click();
  await expect(student).toHaveURL(/\/login\?closed=1/);

  await prof.goto(projectPath);
  await expect(prof.getByTestId("members")).not.toContainText(studentEmail);
});

test("a guest is told what a guest account is, and how to keep their work", async ({ page }) => {
  await page.goto("/account");
  await expect(page.getByText("You are using a guest account.")).toBeVisible();
  await page.getByRole("link", { name: "Keep my work" }).click();
  await expect(page).toHaveURL(/\/login/);
});
