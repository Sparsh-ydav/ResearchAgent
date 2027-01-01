import { expect, test } from "@playwright/test";
import { newUserPage, uniqueEmail } from "./helpers";

// Acceptance 1: Professor creates project → invites student → student accepts → both see the same project.
test("professor creates a project, invites a student, and both see it", async ({ browser }) => {
  const profEmail = uniqueEmail("prof");
  const studentEmail = uniqueEmail("student");
  const title = `Drought resilience ${Date.now()}`;

  // Professor creates the project.
  const prof = await newUserPage(browser, profEmail);
  await prof.getByRole("link", { name: "New project" }).click();
  await prof.getByLabel("Title").fill(title);
  await prof.getByLabel(/Description/).fill("How soil microbes recover after drought.");
  await prof.getByLabel(/Deadline/).fill("2030-06-30");
  await prof.getByLabel("Citation style").selectOption("harvard");
  await prof.getByRole("button", { name: "Create project" }).click();

  await expect(prof.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(prof.getByText("You are the professor")).toBeVisible();
  const projectUrl = new URL(prof.url()).pathname;

  // Professor invites the student and gets a single-use link.
  await prof.getByLabel("Student's email").fill(studentEmail);
  await prof.getByRole("button", { name: "Send invite" }).click();
  const link = await prof.getByTestId("invite-link").inputValue();
  expect(link).toMatch(/\/invite\/[0-9a-f]{64}$/);
  const invitePath = new URL(link).pathname;
  await expect(prof.getByRole("table")).toContainText(studentEmail);
  await expect(prof.getByRole("table")).toContainText("Pending");

  // Student signs in from the invite and accepts.
  const student = await newUserPage(browser, studentEmail, invitePath);
  await expect(student.getByText(`has invited you to join ${title}`)).toBeVisible();
  await student.getByRole("button", { name: "Accept invitation" }).click();

  await expect(student).toHaveURL(projectUrl);
  await expect(student.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(student.getByText("You are the student")).toBeVisible();
  // Students don't get professor controls.
  await expect(student.getByLabel("Student's email")).toHaveCount(0);
  await student.goto(`${projectUrl}/settings`);
  await expect(student.getByRole("heading", { name: "Leave this project" })).toBeVisible();
  await expect(student.getByRole("button", { name: /Save settings|Delete|Remove/ })).toHaveCount(0);
  await expect(student.getByLabel("Student's email")).toHaveCount(0);

  // Both see the same project with both members.
  for (const page of [prof, student]) {
    await page.goto(projectUrl);
    const members = page.getByTestId("members");
    await expect(members).toContainText(profEmail);
    await expect(members).toContainText(studentEmail);
    await page.goto("/projects");
    await expect(page.getByRole("link", { name: title })).toBeVisible();
  }

  // The invite is now used up.
  await prof.goto(`${projectUrl}/settings`);
  await expect(prof.getByRole("table")).toContainText("Accepted");
  await student.goto(invitePath);
  await expect(student.getByText("already been used")).toBeVisible();
});

test("another student cannot open the project or use the invite", async ({ browser }) => {
  const prof = await newUserPage(browser, uniqueEmail("prof"));
  await prof.getByRole("link", { name: "New project" }).click();
  await prof.getByLabel("Title").fill(`Private ${Date.now()}`);
  await prof.getByRole("button", { name: "Create project" }).click();
  await expect(prof.getByText("You are the professor")).toBeVisible();
  const projectUrl = new URL(prof.url()).pathname;

  await prof.getByLabel("Student's email").fill(uniqueEmail("invited"));
  await prof.getByRole("button", { name: "Send invite" }).click();
  const invitePath = new URL(await prof.getByTestId("invite-link").inputValue()).pathname;

  const outsider = await newUserPage(browser, uniqueEmail("outsider"));
  await outsider.goto(projectUrl);
  await expect(outsider.getByRole("heading", { name: "Not found" })).toBeVisible();

  await outsider.goto(invitePath);
  await expect(outsider.getByText("This invite was sent to")).toBeVisible();
  await expect(outsider.getByRole("button", { name: "Accept invitation" })).toHaveCount(0);
});
