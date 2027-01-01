import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { strFromU8, unzipSync } from "fflate";
import type { Database, Json } from "../../src/lib/database.types";
import { pdfText } from "../pdf-text";
import { createProjectWithStudent, newUserPage, test, uniqueEmail } from "./helpers";

type Client = SupabaseClient<Database>;

const connect = (key: string): Client =>
  createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });

/** The database as this person, without a browser. */
async function signedIn(email: string): Promise<Client> {
  const { data, error } = await connect(process.env.SUPABASE_SECRET_KEY!).auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const client = connect(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  const { error: refused } = await client.auth.verifyOtp({ type: "email", token_hash: data.properties.hashed_token });
  if (refused) throw refused;
  return client;
}

async function ok<T>(call: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await call;
  if (error) throw new Error(error.message);
  return data!;
}

/** Writes in a section that is still empty. */
const write = (student: Client, sectionId: string, blocks: Json[], stored: Json[] = blocks) =>
  ok(
    student.rpc("save_section_steps", {
      p_section_id: sectionId,
      p_base_version: 0,
      p_client_id: "e2e",
      p_steps: [{ stepType: "replace", from: 0, to: 2, slice: { content: blocks } }],
      p_content: { type: "doc", content: stored },
    }),
  );

async function download(page: Page, name: "PDF" | "Word") {
  const started = page.waitForEvent("download");
  await page.getByRole("link", { name: `Download ${name}` }).click();
  const file = await started;
  await expect(page.getByText(`The ${name} file is in your downloads.`)).toBeVisible();
  return { name: file.suggestedFilename(), bytes: new Uint8Array(readFileSync(await file.path())) };
}

test("everyone on a project reads the whole paper and downloads it, and nobody else does", async ({ browser }) => {
  const { prof, student, profEmail, studentEmail, projectPath, projectId, title } = await createProjectWithStudent(browser);
  const asStudent = await signedIn(studentEmail);
  const asProf = await signedIn(profEmail);
  const sections = await ok(asStudent.from("sections").select("id, title").eq("project_id", projectId).order("position"));
  const idOf = (name: string) => sections.find((s) => s.title === name)!.id;

  const text = (value: string, ...marks: Json[]): Json => ({ type: "text", text: value, ...(marks.length && { marks }) });
  await write(asStudent, idOf("Introduction"), [
    { type: "heading", attrs: { level: 2 }, content: [text("Why soil matters")] },
    { type: "paragraph", content: [text("Soil is "), text("alive", { type: "bold" }), text(" & well.")] },
    { type: "orderedList", attrs: { start: 1 }, content: [{ type: "listItem", content: [{ type: "paragraph", content: [text("First question")] }] }] },
  ]);
  const source = await ok(asStudent.rpc("add_source", { p_project_id: projectId, p_kind: "url", p_title: "A field guide", p_authors: "Lee, C.", p_year: 2019, p_link: "https://example.org/guide", p_file_path: null as unknown as string }));
  await ok(asStudent.rpc("add_source", { p_project_id: projectId, p_kind: "url", p_title: "Not reviewed", p_authors: "", p_year: 2020, p_link: "https://example.org/other", p_file_path: null as unknown as string }));
  const { error } = await asProf.rpc("review_source", { p_source_id: source, p_status: "approved", p_note: "" });
  expect(error).toBeNull();

  await test.step("the student reads it", async () => {
    await student.goto(`${projectPath}/read`);
    await expect(student.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const paper = student.getByRole("article", { name: "The paper" });
    const introduction = paper.getByRole("region", { name: "Introduction" });
    await expect(introduction.getByRole("heading", { level: 3, name: "Why soil matters" })).toBeVisible();
    await expect(introduction).toContainText("Soil is alive & well.");
    await expect(paper.getByRole("region", { name: "Abstract" })).toContainText("This section is not written yet.");
    await expect(paper).toContainText("Lee, C. (2019). A field guide. https://example.org/guide");
    await expect(paper).not.toContainText("Not reviewed");
    await expect(paper).toContainText("1 source was left out: 1 waiting for review.");
    await expect(introduction.getByRole("link", { name: "Edit this section" })).toHaveAttribute("href", `${projectPath}/paper/${idOf("Introduction")}`);

    const contents = student.getByRole("navigation", { name: "Contents" });
    await contents.getByRole("link", { name: /References/ }).click();
    await expect(contents.getByRole("link", { name: /References/ })).toHaveAttribute("aria-current", "true");
  });

  await test.step("a student downloads both files", async () => {
    const pdf = await download(student, "PDF");
    expect(pdf.name).toMatch(/, \d{4}-\d\d-\d\d\.pdf$/);
    expect(pdfText(pdf.bytes)).toContain("Soil is alive & well.");

    const word = await download(student, "Word");
    expect(word.name).toMatch(/, \d{4}-\d\d-\d\d\.docx$/);
    const xml = strFromU8(unzipSync(word.bytes)["word/document.xml"]);
    expect(xml).toContain("Why soil matters");
    expect(xml).toContain("A field guide");
    expect(xml).not.toContain("Not reviewed");
  });

  await test.step("a download that fails says what to do", async () => {
    await student.route("**/download?*", (route) => route.abort());
    await student.getByRole("link", { name: "Download PDF" }).click();
    await expect(student.getByText("We couldn't reach the server. Check your connection and try again.")).toBeVisible();
    await student.unroute("**/download?*");
  });

  await test.step("it prints without the site around it", async () => {
    await student.emulateMedia({ media: "print" });
    for (const name of ["Main", "Account", "Project"]) await expect(student.getByRole("navigation", { name })).toBeHidden();
    await expect(student.getByRole("link", { name: "Download PDF" })).toBeHidden();
    await expect(student.getByRole("link", { name: "Edit this section" }).first()).toBeHidden();
    await expect(student.getByText("Soil is alive & well.")).toBeVisible();
    await student.emulateMedia({ media: "screen" });
  });

  await test.step("the professor can open any section to comment, and download too", async () => {
    await prof.goto(`${projectPath}/read`);
    await expect(prof.getByRole("region", { name: "Introduction" }).getByRole("link", { name: "Open and comment" })).toBeVisible();
    expect((await prof.request.get(`${projectPath}/download?format=docx`)).headers()["cache-control"]).toBe("private, no-store");
  });

  await test.step("a damaged section doesn't take the rest with it", async () => {
    // A student can store text that the editor never wrote, by calling the database directly.
    await write(asStudent, idOf("Results"), [{ type: "paragraph", content: [text("Odd")] }], [{ type: "strange", content: [text("Odd")] }]);
    await student.reload();
    await expect(student.getByRole("region", { name: "Results" }).getByRole("alert")).toContainText("damaged");
    await expect(student.getByRole("region", { name: "Introduction" })).toContainText("Soil is alive & well.");
    expect((await student.request.get(`${projectPath}/download?format=pdf`)).status()).toBe(200);
  });

  await test.step("others get nothing", async () => {
    const stranger = await newUserPage(browser, uniqueEmail("stranger"));
    for (const path of ["read", "download?format=pdf", "download?format=docx"]) {
      expect((await stranger.request.get(`${projectPath}/${path}`)).status(), path).toBe(404);
    }
    const nobody = await browser.newContext();
    const page = await nobody.newPage();
    expect((await page.goto(`${projectPath}/download?format=pdf`))!.status()).toBe(401);
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", `/login?next=${encodeURIComponent(`${projectPath}/read`)}`);
    await nobody.close();
  });
});
