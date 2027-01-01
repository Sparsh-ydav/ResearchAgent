import { createClient } from "@supabase/supabase-js";
import { expect, type Browser, type Page } from "@playwright/test";
import { newUserPage, test, uniqueEmail } from "./helpers";

// Every test has its own project and people, so they can run side by side.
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

/** A project with a professor and a student, made without the screens that 01-project-invite covers. */
async function createProject(browser: Browser, { professor = true } = {}) {
  const [profEmail, studentEmail] = [uniqueEmail("prof"), uniqueEmail("student")];
  const [prof, student] = await Promise.all([apiAs(profEmail), apiAs(studentEmail)]);
  const { data: id, error } = await prof.rpc("create_project", { p_title: "Drought and soil", p_description: "", p_deadline: null, p_citation_style: "apa" });
  if (error) throw error;
  const { data: invite } = await prof.rpc("create_invite", { p_project_id: id, p_email: studentEmail });
  await student.rpc("accept_invite", { p_token: invite![0].token });
  const { data: sections } = await prof.from("sections").select("id, title").eq("project_id", id).order("position");
  const path = (title: string) => `/projects/${id}/paper/${sections!.find((s) => s.title === title)!.id}`;

  const home = `/projects/${id}`;
  const [studentPage, profPage] = await Promise.all([
    newUserPage(browser, studentEmail, home),
    professor ? newUserPage(browser, profEmail, home) : (undefined as unknown as Page),
  ]);
  return { home, path, api: student, studentEmail, profEmail, studentPage, profPage };
}

const text = (page: Page) => page.locator(".ProseMirror");
const saveStatus = (page: Page) => page.getByTestId("save-status");
const row = (page: Page, title: string) => page.getByRole("list", { name: "Sections" }).getByRole("listitem").filter({ has: page.getByRole("link", { name: title, exact: true }) });

/** Puts the cursor just after some text and types. */
async function typeAfter(page: Page, anchor: string, words: string) {
  await text(page).evaluate((root, wanted) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent!.indexOf(wanted);
      if (at < 0) continue;
      (root as HTMLElement).focus();
      getSelection()!.collapse(node, at + wanted.length);
      return;
    }
    throw new Error(`"${wanted}" not found`);
  }, anchor);
  await page.waitForTimeout(50); // the editor reads the selection from an event
  await page.keyboard.type(words);
}

test("the student writes, the professor reads along but can't type, and each sees who is there", async ({ browser }) => {
  const { path, home, studentPage: student, profPage: prof, studentEmail, profEmail } = await createProject(browser);
  const studentName = studentEmail.split("@")[0];
  const profName = profEmail.split("@")[0];
  await expect(prof.getByRole("list", { name: "Sections" }).getByRole("listitem")).toHaveCount(8);

  await student.goto(path("Introduction"));
  await expect(row(prof, "Introduction")).toContainText(`Viewing now: ${studentName}`);
  await prof.getByRole("link", { name: "Introduction" }).click();
  await expect(prof.getByTestId("viewers")).toHaveText(`You, ${studentName}`);
  await expect(student.getByTestId("viewers")).toHaveText(`You, ${profName}`);

  await text(student).click();
  await student.getByRole("button", { name: "Heading", exact: true }).click();
  await student.keyboard.type("Why soil matters");
  await student.keyboard.press("Enter");
  await student.keyboard.type("Drought changes ");
  await student.keyboard.press("ControlOrMeta+b");
  await student.keyboard.type("everything");
  await expect(text(prof).getByRole("heading", { name: "Why soil matters" })).toBeVisible({ timeout: 3000 });
  await expect(text(prof).locator("strong")).toHaveText("everything", { timeout: 3000 });
  await expect(prof.getByTestId("word-count")).toHaveText("6 words");
  await expect(saveStatus(student)).toHaveText("Saved");

  // The professor can't type, and has no tools for it.
  await expect(prof.getByRole("button", { name: "Bold" })).toHaveCount(0);
  await expect(text(prof)).toHaveAttribute("aria-readonly", "true");
  await text(prof).click();
  await prof.keyboard.type("intruder");
  await prof.keyboard.press("Enter");
  await prof.keyboard.press("ControlOrMeta+a");
  await prof.keyboard.press("Backspace");
  await prof.keyboard.press("ControlOrMeta+b");
  await expect(text(prof)).toHaveText("Why soil mattersDrought changes everything");

  await student.reload();
  await expect(text(student)).toHaveText("Why soil mattersDrought changes everything");

  // Back on the project page, the student is no longer shown as a reader of the section.
  await student.getByRole("link", { name: "Drought and soil" }).click();
  await expect(student).toHaveURL(home);
  await expect(prof.getByTestId("viewers")).toHaveText("You");
  await expect(row(student, "Introduction")).toContainText("Drafting");
  await expect(row(student, "Introduction")).toContainText("6 words");
  await expect(row(student, "Introduction")).toContainText(`by ${studentName}`);
});

test("two student sessions editing the same paragraph keep both edits, and deleted words are offered back", async ({ browser }) => {
  const { path, studentPage: one } = await createProject(browser, { professor: false });
  await one.goto(path("Methodology"));
  await text(one).click();
  await one.keyboard.type("We sampled the soil weekly.");
  await one.keyboard.press("Enter");
  await one.keyboard.type("Doomed sentence.");
  await expect(saveStatus(one)).toHaveText("Saved");

  const two = await one.context().newPage();
  await two.goto(path("Methodology"));
  await expect(text(two)).toContainText("Doomed sentence.");

  await Promise.all([typeAfter(one, "We", " carefully"), typeAfter(two, "weekly", " for a year")]);
  for (const page of [one, two]) {
    await expect(text(page).locator("p").first()).toHaveText("We carefully sampled the soil weekly for a year.");
    await expect(saveStatus(page)).toHaveText("Saved");
  }

  // Hold back the second session's save while the first deletes the paragraph it is typing in.
  await two.route("**/paper/**", (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));
  await typeAfter(two, "Doomed", " but treasured");
  await one.bringToFront();
  await text(one).locator("p").nth(1).click({ clickCount: 3 });
  await one.keyboard.press("Backspace");
  await expect(saveStatus(one)).toHaveText("Saved");
  await expect(two.getByTestId("lost-words")).toContainText("but treasured");
  await expect(two.getByRole("button", { name: "Copy words" })).toBeVisible();
  await two.getByRole("button", { name: "Dismiss" }).click();
  await expect(two.getByTestId("lost-words")).toHaveCount(0);
});

/** Two sessions of one student on a long section, with the cursor of the second in its last paragraph. */
async function longSection(browser: Browser) {
  const { home, path, api, studentEmail, studentPage: two } = await createProject(browser, { professor: false });
  const section = path("Methodology").split("/").pop()!;
  const steps = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1}.`);
  const content = { type: "doc", content: steps.map((words) => ({ type: "paragraph", content: [{ type: "text", text: words }] })) };
  const { error } = await api.rpc("save_section_steps", {
    p_section_id: section,
    p_base_version: 0,
    p_client_id: "test",
    p_steps: [{ stepType: "replace", from: 0, to: 2, slice: { content: content.content } }],
    p_content: content,
  });
  if (error) throw error;
  // Another browser, so nothing passes between the two but the text.
  const one = await newUserPage(browser, studentEmail, path("Methodology"));
  await two.goto(path("Methodology"));
  await expect(text(two)).toContainText("Paragraph 60.");

  // Saves go to the address of the page on screen, which may be the project's by then.
  const block = () => two.route("**/projects/**", (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));
  const deleteLast = async () => {
    await text(one).locator("p").last().click({ clickCount: 3 });
    await one.keyboard.press("Backspace");
    await expect(saveStatus(one)).toHaveText("Saved");
  };
  return { home, path: path("Methodology"), two, block, deleteLast };
}

test("lost words are offered after leaving the page, and stay until they are dismissed", async ({ browser }) => {
  const { home, path, two, block, deleteLast } = await longSection(browser);
  await block();
  await typeAfter(two, "Paragraph 60", " treasured");
  await two.getByRole("link", { name: "Drought and soil" }).click();
  await expect(two).toHaveURL(home);
  await deleteLast();
  await two.unroute("**/projects/**");
  await expect.poll(() => two.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(":lost:")).length), { timeout: 40_000 }).toBe(1);

  const words = two.getByTestId("lost-words");
  await two.getByRole("link", { name: "Methodology" }).click();
  await expect(words).toHaveText("treasured");
  await two.reload();
  await expect(words).toHaveText("treasured");
  await two.getByRole("button", { name: "Dismiss" }).click();
  await expect(words).toHaveCount(0);
  await two.goto(path);
  await expect(text(two)).toContainText("Paragraph 59.");
  await expect(words).toHaveCount(0);
});

for (const [width, height] of [[1280, 720], [390, 844]]) {
  test(`lost words appear where the person is typing, at ${width}px`, async ({ browser }) => {
    const { two, block, deleteLast } = await longSection(browser);
    await two.setViewportSize({ width, height });
    await block();
    await typeAfter(two, "Paragraph 60", " treasured");
    await deleteLast();

    const words = two.getByTestId("lost-words");
    await expect(words).toBeInViewport({ ratio: 1 });
    await expect(two.getByRole("button", { name: "Dismiss" })).toBeInViewport({ ratio: 1 });
    await expect(text(two)).toBeFocused();
    await two.keyboard.type("Going on");
    await expect(words).toBeInViewport({ ratio: 1 });
    // The line being typed is below the notice, not behind it.
    const [bar, line] = await Promise.all([two.locator(".workspace-bar").boundingBox(), text(two).locator("p").last().boundingBox()]);
    expect(line!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height);
    expect(line!.y + line!.height).toBeLessThanOrEqual(height);
    await expect(text(two).locator("p").last()).toContainText("Going on");
  });
}

test("a failed save says so and recovers, and unsent edits survive a reload", async ({ browser }) => {
  const { path, studentPage: page } = await createProject(browser, { professor: false });
  await page.goto(path("Results"));
  await text(page).click();
  await page.keyboard.type("Safe.");
  await expect(saveStatus(page)).toHaveText("Saved");

  const block = () => page.route("**/paper/**", (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));
  await block();
  await page.keyboard.type(" Unsent.");
  await expect(saveStatus(page)).toHaveText("Not saved, retrying…");
  await page.unroute("**/paper/**");
  await page.getByRole("button", { name: "Try now" }).click();
  await expect(saveStatus(page)).toHaveText("Saved");

  await block();
  await page.keyboard.type(" Still here.");
  await expect(saveStatus(page)).toHaveText("Not saved, retrying…");
  await page.reload();
  await expect(text(page)).toHaveText("Safe. Unsent. Still here.");

  // A second tab doesn't take the first one's unsent edits.
  const other = await page.context().newPage();
  await other.goto(path("Results"));
  await expect(text(other)).toHaveText("Safe. Unsent.");
  await page.unroute("**/paper/**");
  for (const tab of [page, other]) await expect(text(tab)).toHaveText("Safe. Unsent. Still here.", { timeout: 20_000 });
  await expect(saveStatus(page)).toHaveText("Saved");

  // Leaving at once, by a link, still saves.
  await typeAfter(page, "Still here.", " Bye.");
  await page.getByRole("link", { name: "Drought and soil" }).click();
  await expect(text(other)).toHaveText("Safe. Unsent. Still here. Bye.");
});

test("the outline, the sections before and after, focus mode and the panel", async ({ browser }) => {
  const { path, studentPage: student, profPage: prof } = await createProject(browser);
  await Promise.all([student.goto(path("Introduction")), prof.goto(path("Abstract"))]);
  const outline = (page: Page) => page.getByRole("navigation", { name: "Outline" });
  const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

  // The outline follows the text here, and the other sections for everyone.
  await expect(outline(student).getByRole("list", { name: "Sections of the paper" }).getByRole("listitem")).toHaveCount(8);
  await expect(outline(student).getByRole("link", { name: /Introduction/ })).toHaveAttribute("aria-current", "page");
  await text(student).click();
  await student.getByRole("button", { name: "Subheading", exact: true }).click();
  await student.keyboard.type("Dry years");
  const heading = outline(student).getByRole("button", { name: "Dry years" });
  await expect(heading).toBeVisible();
  await expect(outline(prof).getByRole("link", { name: /Introduction/ })).toContainText("2 words", { timeout: 15_000 });
  await student.getByRole("button", { name: "Shortcuts" }).focus();
  await heading.click();
  await expect(text(student)).toBeFocused();

  // A tool that can't be used says why.
  await student.getByRole("button", { name: "Improve", exact: true }).focus();
  await student.keyboard.press("Enter");
  await expect(student.getByText("Select the words you want a suggestion for first.")).toBeVisible();

  // Focus mode leaves the text, its tools and whether it is saved, also after a reload.
  await student.getByRole("button", { name: "Focus", exact: true }).click();
  await expect(outline(student)).toBeHidden();
  await expect(student.getByRole("tablist")).toBeHidden();
  await expect(student.getByRole("banner")).toBeHidden();
  await expect(saveStatus(student)).toHaveText("Saved");
  await student.reload();
  await expect(student.getByRole("button", { name: "Leave focus mode" })).toBeVisible();
  await expect(outline(student)).toBeHidden();
  await text(student).focus();
  await student.keyboard.press("Escape");
  await expect(outline(student)).toBeVisible();

  // The panel stays hidden too, until something has to be shown in it.
  await student.getByRole("button", { name: "Hide panel" }).click();
  await student.reload();
  await expect(student.getByRole("button", { name: "Show panel" })).toBeVisible();
  await student.getByRole("button", { name: "Cite", exact: true }).click();
  await expect(student.getByRole("tab", { name: "Sources" })).toHaveAttribute("aria-selected", "true");

  await student.getByRole("link", { name: "Next section" }).click();
  await expect(title(student, "Literature Review")).toBeVisible();
  await expect(text(student)).toBeVisible();
  await student.keyboard.press("Alt+PageUp");
  await expect(title(student, "Introduction")).toBeVisible();
  await expect(text(student)).toBeFocused();
});

test("sections can be added, and reordered with only the keyboard", async ({ browser }) => {
  const { home, studentPage: page, profPage: prof } = await createProject(browser);
  const titles = (p: Page) => p.getByRole("list", { name: "Sections" }).getByRole("heading", { level: 3 });

  await page.getByLabel("Add a section").fill("Appendix");
  await page.keyboard.press("Enter");
  await expect(titles(page)).toHaveCount(9);
  await expect(titles(prof)).toHaveCount(9);
  await expect(page.getByLabel("Add a section")).toHaveValue("");

  const up = page.getByRole("button", { name: "Move Introduction up" });
  await up.focus();
  await page.keyboard.press("Enter");
  await expect(titles(page).first()).toHaveText("Introduction");
  await expect(page.getByRole("status").filter({ hasText: "Introduction is now 1 of 9." })).toHaveCount(1);
  await expect(up).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Move Introduction down" })).toBeFocused();
  const order = ["Abstract", "Literature Review", "Introduction", "Methodology", "Results", "Discussion", "Conclusion", "References", "Appendix"];
  await expect(titles(page)).toHaveText(order);
  await expect(titles(prof)).toHaveText(order);
  await page.goto(home);
  await expect(titles(page)).toHaveText(order);
});

test("a section goes from draft to approved, and an edit reopens it", async ({ browser }) => {
  const { path, studentPage: student, profPage: prof } = await createProject(browser);
  await Promise.all([student.goto(path("Abstract")), prof.goto(path("Abstract"))]);
  const status = (page: Page) => page.getByTestId("section-status");

  await expect(status(student)).toHaveText("Not started");
  await expect(prof.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await text(student).click();
  await student.keyboard.type("Ready soon.");
  await student.getByRole("button", { name: "Mark ready for review" }).click(); // saves first
  await expect(status(prof)).toHaveText("Ready for review");
  await expect(student.getByRole("button", { name: "Approve" })).toHaveCount(0);

  await prof.getByRole("button", { name: "Send back to drafting" }).click();
  await expect(status(student)).toHaveText("Drafting");
  await student.getByRole("button", { name: "Mark ready for review" }).click();
  await prof.getByRole("button", { name: "Approve" }).click();
  await expect(status(student)).toHaveText("Approved");
  await expect(prof.getByText("Changed to approved.")).toBeVisible();

  await expect(student.getByText("This section is approved. If you change the text")).toBeVisible();
  await typeAfter(student, "Ready soon.", " Or not.");
  await expect(status(prof)).toHaveText("Drafting");
  await expect(text(prof)).toHaveText("Ready soon. Or not.");
});

test("text that doesn't match its edits can't be approved, and damaged text doesn't break the page", async ({ browser }) => {
  const { path, api, profPage: prof, studentPage: student } = await createProject(browser);
  const id = (title: string) => path(title).split("/").pop()!;
  const step = { stepType: "replace", from: 1, to: 1, slice: { content: [{ type: "text", text: "Honest" }] } };
  const save = (title: string, content: unknown) =>
    api.rpc("save_section_steps", { p_section_id: id(title), p_base_version: 0, p_client_id: "x", p_steps: [step], p_content: content });

  await save("Results", { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Forged" }] }] });
  await api.rpc("set_section_status", { p_section_id: id("Results"), p_status: "ready_for_review", p_version: 1 });
  await prof.goto(path("Results"));
  await prof.getByRole("button", { name: "Approve" }).click();
  await expect(prof.getByText("doesn't match its recorded edits")).toBeVisible();
  await expect(prof.getByTestId("section-status")).toHaveText("Ready for review");

  await save("Discussion", { type: "doc", content: [{ type: "explosion" }] });
  for (const page of [prof, student]) {
    await page.goto(path("Discussion"));
    await expect(page.getByText("The stored text of this section is damaged")).toBeVisible();
    await expect(text(page)).toHaveCount(0);
  }
});
