import { createClient } from "@supabase/supabase-js";
import { expect, type Browser, type Page } from "@playwright/test";
import { LINE_END, newUserPage, SELECT_TO_LINE_END, test, TEXT_START, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "parallel" });

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

async function apiAs(email: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, noSession);
  await admin.auth.admin.createUser({ email, email_confirm: true });
  const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const api = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, noSession);
  const { error } = await api.auth.verifyOtp({ token_hash: data.properties!.hashed_token, type: "email" });
  if (error) throw error;
  return api;
}

const SOURCES: [title: string, authors: string, year: number | null][] = [
  ["Drought legacies in grassland soils", "Okafor, N., & Smith, J. K.", 2021],
  ["Rainfall records", "", null],
  ["A field guide to microbes", "Lee, C.", 2019],
];

/** A project whose first source is approved, second questioned and third withdrawn; its Introduction is open. */
async function open(browser: Browser, { style = "apa", sources = SOURCES, as = "student" }: { style?: string; sources?: typeof SOURCES; as?: "student" | "professor" } = {}) {
  const [profEmail, studentEmail] = [uniqueEmail("prof"), uniqueEmail("student")];
  const [prof, student] = await Promise.all([apiAs(profEmail), apiAs(studentEmail)]);
  const { data: id, error } = await prof.rpc("create_project", { p_title: "Drought and soil", p_description: "", p_deadline: null, p_citation_style: style });
  if (error) throw error;
  const { data: invite } = await prof.rpc("create_invite", { p_project_id: id, p_email: studentEmail });
  await student.rpc("accept_invite", { p_token: invite![0].token });
  const ids: string[] = [];
  for (const [title, authors, year] of sources) {
    const added = await student.rpc("add_source", { p_project_id: id, p_kind: "url", p_title: title, p_authors: authors, p_year: year, p_link: "https://example.org/", p_file_path: null });
    if (added.error) throw added.error;
  }
  const { data: rows } = await student.from("sources").select("id").eq("project_id", id).order("created_at");
  ids.push(...rows!.map((r) => r.id));
  if (ids.length) {
    await prof.rpc("review_source", { p_source_id: ids[0], p_status: "approved", p_note: "" });
    await prof.rpc("review_source", { p_source_id: ids[1], p_status: "questioned", p_note: "Which station?" });
    const { error: failed } = await student.rpc("withdraw_source", { p_source_id: ids[2], p_withdrawn: true });
    if (failed) throw failed;
  }
  const { data: sections } = await prof.from("sections").select("id, title").eq("project_id", id).order("position");
  const path = `/projects/${id}/paper/${sections!.find((s) => s.title === "Introduction")!.id}`;
  const page = await newUserPage(browser, as === "student" ? studentEmail : profEmail, path);
  await expect(text(page)).toBeVisible();
  return { page, id: id as string, path };
}

const text = (page: Page) => page.locator(".ProseMirror");
const insertMenu = (page: Page) => page.getByRole("listbox", { name: "Insert" });
const citePanel = (page: Page) => page.getByRole("region", { name: "Cite a source" });
const saved = (page: Page) => expect(page.getByTestId("save-status")).toHaveText("Saved");

test("typing / in an empty paragraph offers kinds of paragraph", async ({ browser }) => {
  const { page } = await open(browser, { sources: [] });
  await text(page).click();

  // A heading, by filter and Enter. The typed words are gone.
  await page.keyboard.type("/");
  await expect(insertMenu(page).getByRole("option")).toHaveCount(7);
  await page.keyboard.type("head");
  await expect(insertMenu(page).getByRole("option")).toHaveCount(2);
  await expect(insertMenu(page).getByRole("option", { selected: true })).toContainText("Heading");
  await page.keyboard.press("Enter");
  await expect(insertMenu(page)).toHaveCount(0);
  await page.keyboard.type("Drought");
  await expect(text(page).getByRole("heading", { level: 2, name: "Drought" })).toBeVisible();

  // Arrow keys. The editor says which one is on.
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  const list = insertMenu(page).getByRole("option", { selected: true });
  await expect(list).toContainText("Bulleted list");
  await expect(text(page)).toHaveAttribute("aria-activedescendant", (await list.getAttribute("id"))!);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Sandy soils");
  await expect(text(page).getByRole("listitem")).toHaveText("Sandy soils");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");

  // Escape leaves the "/" as ordinary text, and the menu stays away.
  await page.keyboard.type("/");
  await expect(insertMenu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(insertMenu(page)).toHaveCount(0);
  await page.keyboard.type("quote");
  await expect(insertMenu(page)).toHaveCount(0);
  await expect(text(page)).toContainText("/quote");

  // So does a "/" among other words.
  await page.keyboard.press("Enter");
  await page.keyboard.type("dry and/or wet /");
  await expect(insertMenu(page)).toHaveCount(0);
  await saved(page);
});

test("a citation goes where the cursor was, and can be undone", async ({ browser }) => {
  const { page } = await open(browser);
  await text(page).click();
  await page.keyboard.type("Soil recovers slowly, as shown");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/cite");
  await page.keyboard.press("Enter");

  const panel = citePanel(page);
  await expect(panel.getByRole("searchbox", { name: "Find a source" })).toBeFocused();
  await expect(panel.getByRole("list", { name: "Sources to cite" }).getByRole("listitem")).toHaveCount(2); // the withdrawn one isn't there
  await expect(panel.getByRole("listitem").first()).toContainText("(Okafor & Smith, 2021)");
  await expect(panel.getByRole("listitem").last()).toContainText("Not approved: questioned");

  // Back to the end of the first line, then to the search box: the place is kept.
  await page.keyboard.press("Escape");
  await expect(text(page)).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(panel).toContainText("Goes after Soil recovers slowly, as shown");
  await panel.getByRole("searchbox").fill("okafor 2021");
  await expect(panel.getByRole("status").first()).toHaveText("1 of 2 match");
  await panel.getByLabel(/^Pages/).fill("12-14");
  await panel.getByRole("button", { name: "Cite Drought legacies in grassland soils" }).click();
  await expect(text(page)).toHaveText("Soil recovers slowly, as shown (Okafor & Smith, 2021, pp. 12–14)");
  await expect(text(page)).toBeFocused();
  await page.keyboard.type(".");
  await expect(text(page)).toHaveText("Soil recovers slowly, as shown (Okafor & Smith, 2021, pp. 12–14).");
  await saved(page);

  // The other form, at the start of the text. The pages were for one citation only.
  await page.keyboard.press(TEXT_START);
  await panel.getByRole("radio", { name: "Author (year)" }).check();
  await panel.getByRole("button", { name: "Cite Drought legacies in grassland soils" }).click();
  await expect(text(page)).toContainText("Okafor and Smith (2021) Soil recovers");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(text(page)).not.toContainText("Okafor and Smith (2021)");
  await saved(page);
});

test("numbered styles cite by number, and say that numbers can shift", async ({ browser }) => {
  const { page } = await open(browser, { style: "ieee" });
  await text(page).click();
  await page.keyboard.type("Soil recovers slowly");
  await page.getByRole("button", { name: "Cite", exact: true }).first().click();
  const panel = citePanel(page);
  await expect(panel).toContainText("A number can shift");
  await expect(panel.getByRole("radio")).toHaveCount(0);
  await panel.getByRole("button", { name: "Cite Drought legacies in grassland soils" }).click();
  await expect(text(page)).toHaveText("Soil recovers slowly [1]");
});

test("a project without sources leads to the sources page, and a professor only reads", async ({ browser }) => {
  const empty = await open(browser, { sources: [] });
  await empty.page.getByRole("tab", { name: "Sources" }).click();
  await expect(citePanel(empty.page).getByRole("link", { name: "Add a source" })).toHaveAttribute("href", `/projects/${empty.id}/sources`);

  const { page } = await open(browser, { as: "professor" });
  await page.getByRole("tab", { name: "Sources" }).click();
  await expect(citePanel(page).getByRole("listitem").first()).toContainText("(Okafor & Smith, 2021)");
  await expect(citePanel(page).getByRole("button", { name: /^Cite / })).toHaveCount(0);
  await expect(page.getByText("What to look for here")).toBeVisible();
});

test("selected words get their tools, without doubling them for screen readers", async ({ browser }) => {
  const { page } = await open(browser, { sources: [] });
  await text(page).click();
  await page.keyboard.type("Soil recovers slowly");
  const menu = page.getByTestId("selection-menu");
  await expect(menu).toHaveCount(0);
  // For 200 ms after the text gets the focus, ProseMirror takes a jump to its start for a browser fault and undoes it.
  await page.waitForTimeout(250);
  await page.keyboard.press(TEXT_START);
  await page.keyboard.press(SELECT_TO_LINE_END);
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByRole("button", { name: "Comment", exact: true })).toHaveCount(1);

  await menu.getByText("Bold").click();
  await expect(text(page).locator("strong")).toHaveText("Soil recovers slowly");
  await expect(text(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await page.keyboard.press(LINE_END);
  await page.keyboard.press(TEXT_START);
  await page.keyboard.press(SELECT_TO_LINE_END);
  await menu.getByText("Comment").click();
  await expect(page.getByLabel("New comment")).toBeFocused();
});

test("a section has questions to start from, a word goal and a list of shortcuts", async ({ browser }) => {
  const { page, path } = await open(browser, { sources: [] });
  const questions = page.getByRole("list", { name: "Questions for the introduction" });
  await expect(questions.getByRole("listitem")).toHaveCount(5);
  await text(page).click();
  await page.keyboard.type("one two three four five");
  await expect(questions).toBeHidden();
  await page.getByText("What to write here").click();
  await expect(questions).toBeVisible();

  const foot = page.getByRole("group", { name: "About this section" });
  await foot.getByRole("button", { name: "Set a goal" }).click();
  const goal = foot.getByRole("textbox", { name: "Word goal" });
  await goal.fill("many");
  await goal.press("Enter");
  await expect(goal).toHaveAccessibleDescription("Enter a whole number from 1 to 100,000.");
  await goal.fill("20");
  await goal.press("Enter");
  await expect(foot).toContainText("5 of 20 words");
  await expect(foot.getByRole("button", { name: "Change goal" })).toBeFocused();
  await saved(page);
  await page.goto(path);
  await expect(foot).toContainText("5 of 20 words");
  await foot.getByRole("button", { name: "Change goal" }).click();
  await foot.getByRole("button", { name: "Remove goal" }).click();
  await expect(foot.getByRole("button", { name: "Set a goal" })).toBeFocused();

  await foot.getByRole("button", { name: "Shortcuts" }).click();
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog).toContainText("Bold");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(text(page)).toBeFocused();
});
