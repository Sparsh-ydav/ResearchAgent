import { expect, type Page } from "@playwright/test";
import { createProjectWithStudent, LINE_START, SELECT_TO_LINE_END, test } from "./helpers";

test.describe.configure({ mode: "parallel" });

const text = (page: Page) => page.locator(".ProseMirror");
const items = (page: Page) => page.getByRole("list", { name: "Suggestions" }).locator("> li");
const highlight = (page: Page) => page.locator(".ProseMirror .note-suggestion");

/** Selects one paragraph and asks for a suggestion. */
async function ask(page: Page, paragraph: number, kind: string) {
  await text(page).locator("p").nth(paragraph).click();
  await page.keyboard.press(LINE_START);
  await page.keyboard.press(SELECT_TO_LINE_END);
  await page.getByRole("button", { name: "Improve", exact: true }).click();
  await page.getByRole("button", { name: kind }).click();
}

async function open(prof: Page, student: Page, section: string, paragraphs: string[]) {
  await Promise.all([prof, student].map((page) => page.getByRole("link", { name: section }).click()));
  await prof.getByRole("tab", { name: "Suggestions" }).click();
  await text(student).click();
  for (const [i, paragraph] of paragraphs.entries()) {
    if (i) await student.keyboard.press("Enter");
    await student.keyboard.type(paragraph);
  }
  await expect(text(prof)).toHaveText(paragraphs.join(""));
}

// The first half of acceptance 3: two suggestions, one rejected and one approved, and only that one in the paper.
test("the student asks for two suggestions, and only the approved one enters the paper", async ({ browser }) => {
  const { prof, student } = await createProjectWithStudent(browser);
  await open(prof, student, "Results", ["We did teh sampling twice.", "The soil was really dry."]);

  await ask(student, 0, "Fix grammar");
  await expect(items(student)).toHaveCount(1, { timeout: 20_000 }); // the dev server compiles the route first
  await ask(student, 1, "Tighten");
  await expect(items(student)).toHaveCount(2);
  await expect(items(student).first()).toContainText("Waiting for your professor.");
  await expect(student.getByRole("button", { name: "Approve" })).toHaveCount(0);

  // Nothing changes by itself. The professor sees both, with what would change.
  await expect(items(prof)).toHaveCount(2);
  await expect(prof.getByRole("tab", { name: "Suggestions 2 waiting" })).toBeVisible();
  await expect(highlight(prof)).toHaveCount(2);
  await expect(items(prof).first().locator("del")).toContainText("teh");
  await expect(items(prof).first().locator("ins")).toContainText("the");
  await expect(text(prof)).toHaveText("We did teh sampling twice.The soil was really dry.");

  await items(prof).nth(1).getByLabel("Note").fill("Keep the emphasis.");
  await items(prof).nth(1).getByRole("button", { name: "Reject" }).press("Enter");
  await expect(prof.getByText("Suggestion rejected. The text is unchanged.")).toBeVisible();
  await expect(prof.getByRole("heading", { name: "AI suggestions" })).toBeFocused(); // the button is gone
  await expect(items(prof)).toHaveCount(1);
  await items(prof).first().getByRole("button", { name: "Approve" }).click();
  for (const page of [prof, student]) {
    await expect(text(page)).toHaveText("We did the sampling twice.The soil was really dry.");
    await expect(highlight(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Decided (2)" }).click();
    await expect(items(page).first()).toContainText("Approved by");
    await expect(items(page).nth(1)).toContainText("Rejected by");
    await expect(items(page).nth(1)).toContainText("Note: Keep the emphasis.");
  }

  // Undo is for the student's own typing, not for the professor's decision.
  await text(student).focus();
  await student.keyboard.press("ControlOrMeta+z");
  await expect(text(student)).toContainText("We did the sampling");
});

test("a changed original is a conflict, and a failed request leaves no trace", async ({ browser }) => {
  const { prof, student } = await createProjectWithStudent(browser);
  await open(prof, student, "Discussion", ["We found fakebusy soil.", "Rain is very good."]);

  await ask(student, 0, "Improve clarity");
  await expect(student.getByRole("group", { name: "Ask for a suggestion" }).getByRole("status").filter({ hasText: /AI/ })).toBeVisible({ timeout: 20_000 });
  await expect(items(student)).toHaveCount(0);
  await expect(student.getByTestId("save-status")).toHaveText("Saved");
  await expect(highlight(student)).toHaveCount(0);
  await student.getByRole("button", { name: "Cancel" }).click();

  await ask(student, 1, "Tighten");
  await expect(items(prof).getByRole("button", { name: "Approve" })).toBeVisible();
  await text(student).locator("p").nth(1).click();
  await student.keyboard.press(LINE_START);
  for (let i = 0; i < 5; i++) await student.keyboard.press("ArrowRight");
  await student.keyboard.type("often ");
  await expect(items(prof)).toContainText("Conflict:");
  await expect(items(prof).getByRole("button", { name: "Approve" })).toHaveCount(0);
  await items(prof).getByRole("button", { name: "Reject" }).click();
  await expect(prof.getByRole("button", { name: "Decided (1)" })).toBeVisible();
  await expect(text(prof)).toHaveText("We found fakebusy soil.Rain often is very good.");

  // Text from two paragraphs can't be sent.
  await text(student).focus();
  await student.keyboard.press("ControlOrMeta+a");
  await student.getByRole("button", { name: "Improve", exact: true }).click();
  await expect(student.getByText("Select text within one paragraph.")).toBeVisible();
});
