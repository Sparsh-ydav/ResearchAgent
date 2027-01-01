import { expect, type Page } from "@playwright/test";
import { createProjectWithStudent, newUserPage, test, uniqueEmail } from "./helpers";

// The smallest file that readers accept as a PDF.
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);
const pdf = (name = "paper.pdf") => ({ name, mimeType: "application/pdf", buffer: PDF });

const row = (page: Page, title: string) => page.getByTestId("sources").getByRole("listitem").filter({ hasText: title });

async function add(page: Page, title: string) {
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Add source" }).click();
  await expect(page.getByText(`Added “${title}”.`)).toBeVisible();
}

test("a student adds sources and the professor reviews them, live", async ({ browser }) => {
  const { prof, student, studentEmail, projectPath } = await createProjectWithStudent(browser);
  await prof.goto(`${projectPath}/sources`);
  await student.goto(`${projectPath}/sources`);
  await expect(student.getByText("No sources yet.", { exact: false })).toBeVisible();

  // PDF: wrong files are refused before anything is uploaded.
  await student.getByLabel("PDF file", { exact: true }).and(student.locator("[type=file]")).setInputFiles({ ...pdf("fake.pdf"), buffer: Buffer.from("<html>") });
  await expect(student.getByText("That file isn't a PDF.")).toBeVisible();
  await student.locator("[type=file]").setInputFiles(pdf());
  await expect(student.getByText("That file isn't a PDF.")).toHaveCount(0);
  await student.getByLabel(/Authors/).fill("Okafor, N.");
  await student.getByLabel(/Year/).fill("2021");
  await add(student, "Soil microbes after drought");
  await expect(row(student, "Soil microbes")).toContainText("Okafor, N., 2021");
  await expect(row(student, "Soil microbes")).toContainText(`Added by ${studentEmail.split("@")[0]}`);

  // DOI, with field errors first.
  await student.getByRole("radio", { name: "DOI" }).check();
  await student.getByRole("textbox", { name: "DOI" }).fill("not a doi");
  await student.getByRole("button", { name: "Add source" }).click();
  await expect(student.getByRole("textbox", { name: "DOI" })).toBeFocused();
  await expect(student.getByRole("textbox", { name: "DOI" })).toHaveAccessibleDescription(/Enter a valid DOI/);
  await expect(student.getByLabel("Title")).toHaveAccessibleDescription("Enter a title.");
  await student.getByRole("textbox", { name: "DOI" }).fill("doi:10.1038/s41586-020-2649-2");
  await add(student, "Array programming with NumPy");
  await expect(row(student, "NumPy").getByRole("link")).toHaveAttribute("href", "https://doi.org/10.1038/s41586-020-2649-2");

  // Web address.
  await student.getByRole("radio", { name: "Web address" }).check();
  await student.getByRole("textbox", { name: "Web address" }).fill("javascript:alert(1)");
  await student.getByRole("button", { name: "Add source" }).click();
  await expect(student.getByRole("textbox", { name: "Web address" })).toHaveAccessibleDescription(/full web address/);
  await student.getByRole("textbox", { name: "Web address" }).fill("https://example.org/dataset");
  await add(student, "Field measurements 2024");

  // The professor's open page shows all three without a reload.
  await expect(prof.getByTestId("sources").getByRole("listitem")).toHaveCount(3);

  // Questioning needs a note.
  await prof.getByRole("button", { name: "Review: Field measurements 2024" }).click();
  const review = prof.getByRole("form", { name: "Review: Field measurements 2024" });
  await review.getByRole("radio", { name: "Questioned" }).check();
  await review.getByRole("button", { name: "Save review" }).click();
  await expect(review.getByRole("textbox")).toHaveAccessibleDescription("Add a note so the student knows what to fix.");
  await expect(review.getByRole("textbox")).toBeFocused();
  await review.getByRole("textbox").fill("Who collected these?");
  await review.getByRole("button", { name: "Save review" }).click();
  await expect(prof.getByRole("button", { name: "Change review: Field measurements 2024" })).toBeFocused();

  // Approving works from the keyboard alone.
  await prof.getByRole("button", { name: "Review: Soil microbes after drought" }).focus();
  await prof.keyboard.press("Enter");
  await prof.keyboard.press("Space");
  await prof.keyboard.press("Tab");
  await prof.keyboard.press("Tab");
  await prof.keyboard.press("Enter");
  await expect(row(prof, "Soil microbes")).toContainText("Approved");

  // The student sees both outcomes without a reload, and has no controls.
  await expect(row(student, "Field measurements")).toContainText("Questioned");
  await expect(row(student, "Field measurements")).toContainText("Who collected these?");
  await expect(row(student, "Soil microbes")).toContainText("Approved");
  await expect(row(student, "NumPy")).toContainText("Waiting for review");
  await expect(student.getByRole("button", { name: /review/i })).toHaveCount(0);

  // A decision can be changed later.
  await prof.getByRole("button", { name: "Change review: Field measurements 2024" }).click();
  await expect(review.getByRole("textbox")).toHaveValue("Who collected these?");
  await review.getByRole("radio", { name: "Approved" }).check();
  await review.getByRole("button", { name: "Save review" }).click();
  await expect(row(student, "Field measurements")).toContainText("Approved");
});

test("only members can open the sources and their files", async ({ browser }) => {
  const { prof, student, projectPath, projectId } = await createProjectWithStudent(browser);
  await student.goto(`${projectPath}/sources`);
  await student.locator("[type=file]").setInputFiles(pdf());
  await add(student, "Private paper");
  const filePath = (await student.getByRole("link", { name: /Open PDF/ }).getAttribute("href"))!;

  for (const member of [student, prof]) {
    const file = await member.request.get(filePath);
    expect(file.status()).toBe(200);
    expect(await file.body()).toEqual(PDF);
    expect(file.headers()).toMatchObject({
      "content-type": "application/pdf",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
      "content-disposition": `inline; filename="Private paper.pdf"; filename*=UTF-8''Private%20paper.pdf`,
    });
  }

  const outsider = await newUserPage(browser, uniqueEmail("outsider"));
  const guest = await (await browser.newContext()).newPage();
  for (const stranger of [outsider, guest]) {
    await stranger.goto(`${projectPath}/sources`);
    await expect(stranger.getByRole("heading", { name: "Not found" })).toBeVisible();
    const file = await stranger.request.get(filePath);
    expect(file.status()).toBe(404);
    expect(await file.text()).not.toContain("%PDF");
  }

  // Being a member of one project doesn't open another's file through its address.
  const other = await createProjectWithStudent(browser);
  expect((await other.student.request.get(filePath.replace(projectId, other.projectId))).status()).toBe(404);
});

test("on a phone the list comes before the form, which opens with a button", async ({ browser }) => {
  const { student, projectPath } = await createProjectWithStudent(browser);
  await student.setViewportSize({ width: 390, height: 844 });
  await student.goto(`${projectPath}/sources`);
  // With nothing to list yet, the form is open.
  await student.getByRole("radio", { name: "Web address" }).check();
  await student.getByRole("textbox", { name: "Web address" }).fill("https://example.org/a");
  await add(student, "First source");
  await student.reload();
  await expect(student.getByRole("heading", { name: "First source" })).toBeVisible();
  await expect(student.getByLabel("Title")).toBeHidden();
  await student.getByRole("button", { name: "Open the form" }).click();
  await expect(student.getByLabel("Title")).toBeVisible();
  expect(await student.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
