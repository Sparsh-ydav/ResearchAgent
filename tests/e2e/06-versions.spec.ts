import { expect, type Page } from "@playwright/test";
import { createProjectWithStudent, LINE_END, test } from "./helpers";

const text = (page: Page) => page.locator(".ProseMirror");
const versions = (page: Page) => page.getByTestId("versions").locator("> li");
const openVersionsTab = (page: Page) => page.getByRole("tab", { name: "Versions" }).click();

test("the student saves versions, compares them, and restores one while the professor watches", async ({ browser }) => {
  const { prof, student } = await createProjectWithStudent(browser);
  await Promise.all([prof, student].map((page) => page.getByRole("link", { name: "Methodology" }).click()));
  await text(student).click();
  await student.keyboard.type("We");
  // The first edit starts the draft, and every change of status is a version.
  await expect(student.getByTestId("section-status")).toContainText("Drafting");
  await student.keyboard.type(" sampled soil weekly.");
  await student.keyboard.press("Enter");
  await student.keyboard.type("Every plot was fenced.");

  // Saving includes what was typed a moment ago.
  await openVersionsTab(student);
  const save = student.getByRole("button", { name: "Save version" });
  await save.click();
  await expect(student.getByText("Version saved.")).toBeVisible();
  await save.click();
  await expect(student.getByText("Nothing has changed since the last version.")).toBeVisible();
  await expect(prof.getByRole("button", { name: "Save version" })).toHaveCount(0);

  await text(student).locator("p").first().click();
  await student.keyboard.press(LINE_END);
  await student.keyboard.press("Backspace");
  await student.keyboard.type(" for a year.");
  await save.click();
  await expect(student.getByText("Version saved.")).toBeVisible();

  await student.getByRole("link", { name: "See versions" }).click();
  await expect(versions(student)).toHaveCount(3, { timeout: 30_000 }); // the dev server compiles the page first
  await expect(versions(student).nth(2)).toContainText("Changed to drafting");
  await expect(versions(student).nth(1)).toContainText("Saved by the student");
  await expect(versions(student).nth(1)).toContainText("8 words");
  await student.getByRole("link", { name: "Version 3" }).click();
  await expect(student.getByText("The section reads like this now.")).toBeVisible();
  await student.getByRole("link", { name: "Changes from the version before" }).click();
  await expect(student.getByRole("columnheader")).toHaveText(["Version 2", "Version 3"]);
  await expect(student.locator(".versus ins")).toContainText("for a year");

  await student.getByRole("link", { name: "Version 2", exact: true }).click();
  await expect(student.locator(".manuscript")).toHaveText("We sampled soil weekly.Every plot was fenced.");
  await student.getByRole("link", { name: "Changes since then" }).click();
  await expect(student.getByRole("columnheader")).toHaveText(["Version 2", "Text now"]);
  await expect(student.locator(".versus ins")).toContainText("for a year");

  await student.getByRole("button", { name: "Restore this version" }).click();
  await student.getByRole("button", { name: "Cancel" }).click();
  await expect(versions(student)).toHaveCount(3);
  await student.getByRole("button", { name: "Restore this version" }).click();
  await student.getByRole("button", { name: "Restore version 2" }).click();
  await expect(student.getByText("Version 2 is back in the section.")).toBeVisible();
  await expect(versions(student)).toHaveCount(4);
  await expect(versions(student).first()).toContainText("Restored from version 2");

  // It is an edit like any other: the professor's open page follows, and nothing is removed.
  await expect(text(prof)).toHaveText("We sampled soil weekly.Every plot was fenced.");
  await student.getByRole("link", { name: "Open the section" }).click();
  await expect(text(student)).toHaveText("We sampled soil weekly.Every plot was fenced.");

  // The restored text still matches the record of edits, or it couldn't be approved.
  await student.getByRole("button", { name: "Mark ready for review" }).click();
  await prof.getByRole("button", { name: "Approve" }).click();
  await expect(prof.getByTestId("section-status")).toContainText("Approved");

  await openVersionsTab(prof);
  await prof.getByRole("link", { name: "See versions" }).click();
  await expect(versions(prof)).toHaveCount(6);
  await expect(versions(prof).first()).toContainText("Changed to approved");
  await prof.getByRole("link", { name: "Version 3" }).click();
  await expect(prof.locator(".manuscript")).toContainText("weekly for a year.");
  await expect(prof.getByRole("button", { name: "Restore this version" })).toHaveCount(0);
});

test("leaving while a version or a status is being saved works", async ({ browser }) => {
  const { student, projectPath } = await createProjectWithStudent(browser);
  await student.getByRole("link", { name: "Results" }).click();
  await text(student).click();
  await student.keyboard.type("Some words.");
  await expect(student.getByTestId("save-status")).toHaveText("Saved");

  for (const button of ["Save version", "Mark ready for review"]) {
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    const sent = student.waitForRequest((request) => request.method() === "POST");
    await student.route("**/paper/**", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.fallback();
    });
    if (button === "Save version") await openVersionsTab(student);
    await student.getByRole("button", { name: button }).click();
    await sent;
    await student.getByRole("link", { name: /^Project / }).click();
    await expect(student).toHaveURL(projectPath);
    answer();
    await student.unroute("**/paper/**");
    await student.getByRole("link", { name: "Results" }).click();
    await expect(text(student)).toHaveText("Some words.");
  }
});
