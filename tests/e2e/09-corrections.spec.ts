import { expect, type Page } from "@playwright/test";
import { createProjectWithStudent, newUserPage, test, uniqueEmail } from "./helpers";

test("a form with a mistake keeps what was typed, and goes to the mistake", async ({ browser }) => {
  const page = await newUserPage(browser, uniqueEmail("prof"), "/projects/new");
  await page.getByLabel(/Description/).fill("A long description nobody wants to type twice.");
  await page.getByLabel("Citation style").selectOption("ieee");
  await page.getByRole("button", { name: "Create project" }).click();

  await expect(page.getByText("Enter a title.")).toBeVisible();
  await expect(page.getByLabel("Title")).toBeFocused();
  await expect(page.getByLabel(/Description/)).toHaveValue("A long description nobody wants to type twice.");
  await expect(page.getByLabel("Citation style")).toHaveValue("ieee");

  await page.getByLabel("Title").fill("Kept");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Kept" })).toBeVisible();
});

test("invites, sections, sources and names can be corrected, and all of it is recorded", async ({ browser }) => {
  const { prof, student, projectPath } = await createProjectWithStudent(browser);

  // An invite sent to the wrong address.
  const wrong = uniqueEmail("an-address-too-long-for-one-line-on-a-phone");
  await prof.goto(`${projectPath}/settings`);
  await prof.getByLabel("Student's email").fill(wrong);
  await prof.getByRole("button", { name: "Send invite" }).click();
  await expect(prof.getByRole("table")).toContainText(wrong);
  await prof.setViewportSize({ width: 390, height: 844 });
  expect(await prof.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await prof.setViewportSize({ width: 1280, height: 720 });
  const link = new URL(await prof.getByTestId("invite-link").inputValue()).pathname;
  await prof.getByRole("button", { name: `Cancel the invite to ${wrong}` }).click();
  await prof.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(prof.getByRole("row", { name: wrong })).toContainText("Cancelled");
  const invited = await newUserPage(browser, wrong, link);
  await expect(invited.getByText("This invite expired")).toBeVisible();

  // Sections.
  await prof.goto(projectPath);
  const sections = prof.getByRole("list", { name: "Sections" });
  await prof.getByLabel("Add a section").fill("Apendix");
  await prof.getByRole("button", { name: "Add section" }).click();
  await expect(sections.getByRole("heading", { name: "Apendix" })).toBeVisible();
  await prof.getByRole("button", { name: "Rename or remove Apendix" }).click();
  await expect(prof.getByLabel("New name for Apendix")).toBeFocused();
  await prof.getByLabel("New name for Apendix").fill("Appendix");
  await prof.keyboard.press("Enter");
  await expect(sections.getByRole("heading", { name: "Appendix" })).toBeVisible();
  await prof.getByRole("button", { name: "Rename or remove Appendix" }).click();
  await prof.getByRole("button", { name: "Remove section" }).click();
  await expect(sections.getByRole("heading", { name: "Appendix" })).toHaveCount(0);

  // A source with a mistake, approved before anyone saw it.
  await student.goto(`${projectPath}/sources`);
  await student.getByLabel("DOI", { exact: true }).check();
  await student.getByRole("textbox", { name: "DOI" }).fill("10.1000/xyz123");
  await student.getByLabel("Title").fill("On Soli");
  await student.getByRole("button", { name: "Add source" }).click();
  await expect(student.getByRole("heading", { name: "On Soli" })).toBeVisible();
  await expect(student.getByRole("button", { name: "Add source" })).toBeFocused();

  await prof.goto("/projects");
  await expect(prof.getByText("1 source waiting")).toBeVisible();
  await prof.goto(`${projectPath}/sources`);
  await prof.getByRole("button", { name: "Review: On Soli" }).click();
  await prof.getByLabel("approved").check();
  await prof.getByRole("button", { name: "Save review" }).click();
  await expect(prof.getByTestId("sources")).toContainText("Approved");

  await student.reload();
  await student.getByRole("button", { name: "Correct On Soli" }).click();
  const details = student.getByRole("form", { name: "Correct On Soli" });
  await expect(details.getByLabel("Title")).toBeFocused();
  await details.getByLabel("Title").fill("On Soil");
  await details.getByRole("button", { name: "Save changes" }).click();
  await expect(student.getByRole("heading", { name: "On Soil" })).toBeVisible();
  await expect(student.getByTestId("sources")).toContainText("Waiting for review");
  await student.getByRole("button", { name: "Withdraw On Soil" }).click();
  await expect(student.getByTestId("sources")).toContainText("Not in the reference list");
  await student.getByRole("button", { name: "Put back On Soil" }).click();
  await expect(student.getByTestId("sources")).toContainText("Waiting for review");

  // A name.
  await student.goto("/account");
  await student.getByLabel("Full name").fill("Alice Chen");
  await student.getByRole("button", { name: "Save profile" }).click();
  await expect(student.getByText("Profile saved.")).toBeVisible();
  await prof.goto(projectPath);
  await expect(prof.getByTestId("members")).toContainText("Alice Chen");
});

test("a guest is told what they can't do before trying", async ({ page }) => {
  await page.goto("/projects/new");
  await page.getByLabel("Title").fill("Guest project");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Sources" }).click();
  await expect(page.getByText("Sign in with your email to add PDF files.")).toBeVisible();
  await expect(page.getByLabel("PDF file")).toHaveCount(0);

  await page.goto("/login");
  await expect(page.getByText("Your guest projects come with you.")).toBeVisible();
});

test("a signed-in person whose session ends is asked to sign in, not turned into a guest", async ({ browser }) => {
  const page = await newUserPage(browser, uniqueEmail("prof"));
  await page.context().addCookies(
    (await page.context().cookies()).filter((c) => /auth-token/.test(c.name)).map((c) => ({ ...c, value: "base64-eyJicm9rZW4iOnRydWV9" })),
  );
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login\?.*error=session/);
  await expect(page.getByText("Your session has ended.")).toBeVisible();
});

/** A connection so slow that the scripts come long after the page. Returns what lets them through. */
async function holdScripts(page: Page) {
  let release = () => {};
  const arrived = new Promise<void>((resolve) => (release = resolve));
  await page.context().route(/_next\/static\/chunks/, async (route) => {
    await arrived;
    await route.continue();
  });
  return release;
}

test("the sign-in form can be filled in and sent before the scripts have arrived", async ({ page }) => {
  const release = await holdScripts(page);
  const email = uniqueEmail("early");
  await page.goto("/login", { waitUntil: "commit" });
  await page.getByLabel("Student").check();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.waitForTimeout(300);
  await expect(page).toHaveURL("/login");
  release();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
});

test("a form sent before the page's scripts have arrived keeps what was typed, and is sent once they have", async ({ page }) => {
  await page.goto("/projects"); // opens the guest account
  await expect(page).toHaveURL("/projects");
  const release = await holdScripts(page);

  await page.goto("/projects/new", { waitUntil: "commit" });
  await page.getByLabel("Title").fill("Typed early");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL("/projects/new"); // not loaded again, and nothing in the address
  await expect(page.getByLabel("Title")).toHaveValue("Typed early");
  release();
  await expect(page.getByRole("heading", { name: "Typed early" })).toBeVisible();

  await page.goto("/projects");
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1); // sent once
});
