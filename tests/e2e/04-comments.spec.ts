import { expect, type Page } from "@playwright/test";
import { createProjectWithStudent, test, TEXT_START } from "./helpers";

test.describe.configure({ mode: "parallel" });

const text = (page: Page) => page.locator(".ProseMirror");
const threads = (page: Page) => page.getByRole("list", { name: "Comment threads" }).locator("> li");
const highlight = (page: Page) => page.locator(".ProseMirror .note-comment");

/** Selects words with the keyboard: to the start of the text, then arrows. */
async function selectWords(page: Page, before: string, words: string) {
  await text(page).focus();
  await page.keyboard.press(TEXT_START);
  for (let i = 0; i < before.length; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < words.length; i++) await page.keyboard.press("Shift+ArrowRight");
}

// Acceptance 2: the student edits, the professor sees it live and comments, the student replies, the professor resolves.
test("live edit, comment, reply, resolve", async ({ browser }) => {
  const { prof, student, studentEmail, title, projectPath } = await createProjectWithStudent(browser);
  const studentName = studentEmail.split("@")[0];
  await prof.getByRole("link", { name: "Introduction" }).click();
  await student.getByRole("link", { name: "Introduction" }).click();

  await text(student).click();
  await student.keyboard.type("Drought kills all soil life.");
  await expect(text(prof)).toHaveText("Drought kills all soil life.", { timeout: 3000 });
  await student.goto("/projects");

  // The professor selects words and comments, with only the keyboard.
  await selectWords(prof, "Drought ", "kills all");
  await prof.keyboard.press("Control+Alt+m");
  await expect(prof.getByLabel("New comment")).toBeFocused();
  await prof.keyboard.type("Surely not all of it?");
  await prof.getByRole("button", { name: "Add comment" }).press("Enter");
  await expect(threads(prof)).toHaveCount(1);
  await expect(highlight(prof)).toHaveText("kills all");

  // The student is told on every screen on the way there.
  await expect(student.getByRole("listitem").filter({ hasText: title }).getByTestId("unread")).toHaveText("1 new comment");
  await student.goto(projectPath);
  const row = student.getByRole("list", { name: "Sections" }).getByRole("listitem").filter({ hasText: "Introduction" });
  await expect(row.getByTestId("unread")).toHaveText("1 new comment");
  await expect(row).toContainText("Drafting"); // a comment isn't an edit
  await row.getByRole("link").click();
  await expect(threads(student).getByTestId("unread")).toHaveText("1 new");
  await expect(student.getByRole("tab", { name: "Comments 1 open" })).toBeVisible();
  // Going to the words brings their comment up, whatever the panel was showing.
  await student.getByRole("tab", { name: "Versions" }).click();
  await expect(threads(student)).toHaveCount(0);
  await highlight(student).click();
  await expect(threads(student)).toContainText("Surely not all of it?");
  await expect(student.getByTestId("unread")).toHaveCount(0); // now it has been seen
  await student.getByLabel("Reply").fill("No, about half. I'll fix it.");
  await student.getByRole("button", { name: "Send reply" }).click();

  await expect(threads(prof)).toContainText("No, about half.");
  await expect(threads(prof)).toContainText(studentName);
  await prof.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect(prof.getByRole("button", { name: "Reopen" })).toBeVisible();
  await expect(prof.getByRole("button", { name: "Resolved (1)" })).toBeVisible();
  await expect(threads(student)).toContainText("Resolved by");

  // Resolved threads leave the open list, and can be opened again.
  await student.reload();
  await expect(student.getByText("No open comments.")).toBeVisible();
  await expect(highlight(student)).toHaveCount(0);
  await student.getByRole("button", { name: "Resolved (1)" }).click();
  await threads(student).getByRole("button", { name: /kills all/ }).click();
  await student.getByRole("button", { name: "Reopen" }).click();
  await expect(prof.getByRole("button", { name: "Open (1)" })).toBeVisible();
});

test("comments don't disturb typing, undo leaves them alone, and they outlive their words", async ({ browser }) => {
  const { prof, student } = await createProjectWithStudent(browser);
  await prof.getByRole("link", { name: "Methodology" }).click();
  await student.getByRole("link", { name: "Methodology" }).click();
  await text(student).click();
  await student.keyboard.type("We sampled soil.");
  await expect(text(prof)).toHaveText("We sampled soil.");

  await selectWords(prof, "We ", "sampled");
  await prof.getByRole("button", { name: "Comment", exact: true }).click();
  await prof.getByLabel("New comment").fill("How often?");
  const typing = student.keyboard.type(" Every week, at dawn, for a whole year.", { delay: 40 });
  await prof.getByRole("button", { name: "Add comment" }).click();
  await typing;
  for (const page of [prof, student]) {
    await expect(text(page)).toHaveText("We sampled soil. Every week, at dawn, for a whole year.");
    await expect(highlight(page)).toHaveText("sampled");
  }

  // Undoing everything the student typed after the comment doesn't undo the comment.
  await student.keyboard.press("ControlOrMeta+z");
  await expect(highlight(student)).toHaveText("sampled");

  // From the thread to the words.
  await threads(student).getByRole("button", { name: /sampled/ }).click();
  await student.getByRole("button", { name: "Show in text" }).click();
  await expect(text(student)).toBeFocused();
  await expect(student.getByRole("button", { name: "Open comment" })).toBeVisible();

  await student.keyboard.press("ControlOrMeta+a");
  await student.keyboard.press("Delete");
  await expect(text(prof)).toHaveText("");
  await expect(prof.getByText("These words are no longer in the text.")).toBeVisible();
  await expect(threads(prof)).toContainText("How often?");
});
