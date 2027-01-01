import { expect } from "@playwright/test";
import { createProjectWithStudent, newUserPage, test, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "parallel" });

test("a professor deletes a shared project, undoes it, deletes it again and restores it from the list", async ({ browser }) => {
  const { prof, student, projectPath, title } = await createProjectWithStudent(browser, `Shared work ${Date.now()}`);
  const pages = (page: typeof prof) => page.getByRole("list", { name: "Projects", exact: true });

  // An unused invite, to see it stop working.
  await prof.goto(`${projectPath}/settings`);
  await prof.getByLabel("Student's email").fill(uniqueEmail("late"));
  await prof.getByRole("button", { name: "Send invite" }).click();
  await expect(prof.getByRole("table")).toContainText("Pending");

  // The title has to be typed, because a student is on the project.
  const open = prof.getByRole("button", { name: "Delete this project" });
  await open.click();
  const dialog = prof.getByRole("dialog", { name: "Delete this project?" });
  await expect(dialog.getByLabel("To confirm, type the title:")).toBeFocused();
  await prof.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await dialog.getByRole("textbox").fill("something else");
  await dialog.getByRole("button", { name: "Delete project" }).click();
  await expect(dialog.getByRole("status")).toContainText("That isn't the title yet.");
  await expect(dialog.getByRole("textbox")).toBeFocused();
  await dialog.getByRole("textbox").fill(title.toUpperCase());
  await dialog.getByRole("button", { name: "Delete project" }).click();

  await expect(prof.getByTestId("notice")).toContainText(`Deleted “${title}”`);
  await expect(prof.getByTestId("notice")).toBeFocused();
  await expect(prof.getByRole("heading", { name: title })).toHaveCount(0);

  // The student's open page says so without a reload, and their list is empty.
  await expect(student.getByRole("heading", { level: 1, name: "Not found" })).toBeVisible();
  await expect(student.getByText("Its professor may have deleted it", { exact: false })).toBeVisible();
  await student.goto("/projects/deleted");
  await expect(student.getByRole("heading", { name: title })).toBeVisible();
  await expect(student.getByRole("button", { name: /Restore|Remove/ })).toHaveCount(0);

  await prof.getByRole("button", { name: `Undo: restore ${title}` }).click();
  await expect(prof.getByTestId("notice")).toContainText(`Restored “${title}”`);
  await expect(pages(prof).getByRole("link", { name: title })).toBeVisible();
  await student.goto(projectPath);
  await expect(student.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await prof.goto(`${projectPath}/settings`);
  await expect(prof.getByRole("table")).toContainText("Cancelled");

  // From the list this time. Someone else has worked in it, so it can't be destroyed.
  await prof.goto("/projects");
  await prof.getByRole("button", { name: `Delete ${title}` }).click();
  await prof.getByRole("dialog").getByRole("textbox").fill(title);
  await prof.keyboard.press("Enter");
  await expect(prof.getByTestId("notice")).toContainText("Deleted");
  await prof.getByRole("link", { name: /Deleted projects/ }).click();
  await expect(prof.getByText("it can't be removed for good", { exact: false })).toBeVisible();
  await expect(prof.getByRole("button", { name: /for good/ })).toHaveCount(0);
  await prof.getByRole("button", { name: `Restore ${title}` }).click();
  await expect(pages(prof).getByRole("link", { name: title })).toBeVisible();
});

test("a project nobody else worked in can be removed for good", async ({ browser }) => {
  const page = await newUserPage(browser, uniqueEmail("prof"), "/projects/new");
  await page.getByLabel("Title").fill("First try");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "First try" })).toBeVisible();
  const path = new URL(page.url()).pathname;

  // Nobody is on it, so no title to type, and the focus starts on the harmless button.
  await page.goto("/projects");
  await page.getByRole("button", { name: "Delete First try" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.getByRole("dialog").getByRole("button", { name: "Delete project" }).click();
  await page.getByRole("link", { name: /Deleted projects/ }).click();

  await page.getByRole("button", { name: "Remove First try for good" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("First try");
  await page.getByRole("dialog").getByRole("button", { name: "Remove for good" }).click();
  await expect(page.getByTestId("notice")).toContainText("removed for good");
  await expect(page.getByText("There are no deleted projects.")).toBeVisible();
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: "Not found" })).toBeVisible();
});

test("a student can be removed or leave, and the activity page tells it", async ({ browser }) => {
  const first = await createProjectWithStudent(browser);
  const name = first.studentEmail.split("@")[0];
  await first.prof.goto(`${first.projectPath}/settings`);
  await first.prof.getByRole("button", { name: `Remove ${name}` }).click();
  await first.prof.getByRole("dialog").getByRole("button", { name: "Remove from project" }).click();
  await expect(first.prof.getByTestId("notice")).toContainText(`${name} is no longer on this project.`);
  await expect(first.prof.getByTestId("members")).not.toContainText(first.studentEmail);
  await expect(first.student.getByRole("heading", { level: 1, name: "Not found" })).toBeVisible();

  await first.prof.goto(`${first.projectPath}/activity`);
  await expect(first.prof.getByText(`removed “${name}” from the project.`, { exact: false })).toBeVisible();
  await expect(first.prof.getByText(`${name} joined as student.`, { exact: false })).toBeVisible();
  await first.prof.getByRole("navigation", { name: "Person" }).getByRole("link", { name }).click();
  await expect(first.prof.getByText("from the project.", { exact: false })).toHaveCount(0);
  await first.prof.getByRole("navigation", { name: "Kind of activity" }).getByRole("link", { name: "Comments" }).click();
  await expect(first.prof.getByText("Nothing recorded for this choice yet.")).toBeVisible();

  const second = await createProjectWithStudent(browser);
  await second.student.goto("/projects");
  // The smallest phones: nothing is wider than the screen, also where the page hides what sticks out.
  const size = second.student.viewportSize()!;
  await second.student.setViewportSize({ width: 320, height: 700 });
  expect(await second.student.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const next = (await second.student.getByRole("link", { name: /writing/ }).first().boundingBox())!;
  expect(next.x + next.width).toBeLessThanOrEqual(320);
  await second.student.setViewportSize(size);
  await second.student.getByRole("button", { name: `Leave ${second.title}` }).click();
  await second.student.getByRole("dialog").getByRole("button", { name: "Leave project" }).click();
  await expect(second.student.getByTestId("notice")).toContainText("You left the project.");
  await expect(second.student.getByText("Nothing here to defend yet.")).toBeVisible();
});

test("a long list can be searched, and the view stays in the address", async ({ browser }) => {
  test.slow();
  const page = await newUserPage(browser, uniqueEmail("prof"));
  for (const [i, title] of ["Ants", "Bees", "Crows", "Ducks", "Eels", "Foxes", "Geese"].entries()) {
    await page.goto("/projects/new");
    await page.getByLabel("Title").fill(title);
    if (i < 2) await page.getByLabel(/Deadline/).fill(`2031-0${2 - i}-01`);
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
  await page.goto("/projects");
  const names = page.getByRole("list", { name: "Projects", exact: true }).getByRole("heading", { level: 2 });
  await expect(names).toHaveCount(7);
  await page.getByRole("link", { name: "Deadline" }).click();
  await expect(names.first()).toHaveText("Bees");
  await page.getByLabel("Find a project").fill("ee");
  await expect(names).toHaveText(["Bees", "Geese", "Eels"]);
  await expect(page).toHaveURL(/q=ee/);
  await page.reload();
  await expect(names).toHaveText(["Bees", "Geese", "Eels"]);
  await expect(page.getByLabel("Find a project")).toHaveValue("ee");
});
