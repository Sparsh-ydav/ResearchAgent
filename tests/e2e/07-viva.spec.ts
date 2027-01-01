import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { strFromU8, unzipSync } from "fflate";
import type { Database, Json } from "../../src/lib/database.types";
import { pdfPages, pdfText } from "../pdf-text";
import { createProjectWithStudent, newUserPage, test, uniqueEmail } from "./helpers";

type Client = SupabaseClient<Database>;

const connect = (key: string): Client =>
  createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
const server = () => connect(process.env.SUPABASE_SECRET_KEY!);

/** The database as this person, without a browser. */
async function signedIn(email: string): Promise<Client> {
  const { data, error } = await server().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const client = connect(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  const { error: refused } = await client.auth.verifyOtp({ type: "email", token_hash: data.properties.hashed_token });
  if (refused) throw refused;
  return client;
}

async function ok<T>(call: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await call;
  if (error) throw new Error(error.message);
  return data;
}

type Part = [text: string, mark?: { type: "suggestion" | "comment"; attrs: { id: string } }];
const paragraph = (...parts: Part[]): Json => ({
  type: "doc",
  content: [{ type: "paragraph", content: parts.map(([text, mark]) => ({ type: "text", text, ...(mark && { marks: [mark] }) })) }],
});
/** Puts this in place of the one empty paragraph of a new section. */
const fillEmpty = (content: Json): Json => [
  { stepType: "replace", from: 0, to: 2, slice: { content: (content as { content: Json[] }).content } },
];

const viewPage = (page: Page, path: string) => page.goto(`${path}/viva`);
const generated = async (client: Client, projectId: string) =>
  (await ok(client.from("activity_log").select("id").eq("project_id", projectId).eq("event_type", "viva.generated")))!.length;

// The dev server compiles a page on its first visit, which can outlast the wait for the first one below.
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  for (const path of ["/projects/new", `/projects/${randomUUID()}`]) {
    await page.goto(path);
    await page.waitForURL(`**${path}`); // the first visit opens a guest account on the way
  }
  await page.close();
});

test("a professor generates the viva package from everything the project recorded", async ({ browser }) => {
  const { prof, student, profEmail, studentEmail, projectPath, projectId, title } = await createProjectWithStudent(browser);
  const asProf = await signedIn(profEmail);
  const asStudent = await signedIn(studentEmail);
  const sections = (await ok(asStudent.from("sections").select("id, title").eq("project_id", projectId).order("position")))!;
  const intro = sections.find((s) => s.title === "Introduction")!.id;

  // The student writes, asks for two suggestions, and the model's answers are recorded by the server.
  const rejectedId = randomUUID();
  const approvedId = randomUUID();
  const rejected = { type: "suggestion" as const, attrs: { id: rejectedId } };
  const approved = { type: "suggestion" as const, attrs: { id: approvedId } };
  const first = paragraph(["Rain had a small effect. Drought had an effect that was very big."]);
  const save = (base: number, steps: Json, content: Json) =>
    ok(asStudent.rpc("save_section_steps", { p_section_id: intro, p_base_version: base, p_client_id: "e2e", p_steps: steps, p_content: content }));
  expect(await save(0, fillEmpty(first), first)).toMatchObject({ status: "saved", version: 1 });

  const marked = paragraph(["Rain had a "], ["small effect", rejected], [". "], ["Drought had an effect that was very big", approved], ["."]);
  await save(1, [
    { stepType: "addMark", mark: rejected, from: 12, to: 24 },
    { stepType: "addMark", mark: approved, from: 26, to: 65 },
  ], marked);
  await ok(asStudent.rpc("request_ai_suggestion", { p_request_id: rejectedId, p_section_id: intro, p_kind: "clarity", p_original: "small effect" }));
  await ok(asStudent.rpc("request_ai_suggestion", { p_request_id: approvedId, p_section_id: intro, p_kind: "tighten", p_original: "Drought had an effect that was very big" }));
  await ok(server().rpc("record_ai_suggestion", { p_request_id: rejectedId, p_suggested: "negligible influence", p_model: "e2e-model", p_prompt_version: "clarity-7" }));
  await ok(server().rpc("record_ai_suggestion", { p_request_id: approvedId, p_suggested: "Drought had a large effect", p_model: "e2e-model", p_prompt_version: "tighten-7" }));

  // The professor rejects one and approves the other.
  await ok(asProf.rpc("decide_ai_suggestion", { p_suggestion_id: rejectedId, p_decision: "rejected", p_note: "This changes the meaning" }));
  const after = paragraph(["Rain had a "], ["small effect", rejected], [". "], ["Drought had a large effect", approved], ["."]);
  // Only the marked words are replaced: the database refuses an edit that touches anything else.
  const swap: Json = [{ stepType: "replace", from: 26, to: 65, slice: { content: [{ type: "text", text: "Drought had a large effect", marks: [approved] }] } }];
  expect(
    await ok(asProf.rpc("decide_ai_suggestion", {
      p_suggestion_id: approvedId, p_decision: "approved", p_note: "", p_base_version: 3, p_client_id: "e2e-prof", p_steps: swap, p_content: after,
    })),
  ).toMatchObject({ status: "saved" });

  // Comments and sources.
  const threadId = randomUUID();
  const comment = { type: "comment" as const, attrs: { id: threadId } };
  const commented = paragraph(["Rain", comment], [" had a "], ["small effect", rejected], [". "], ["Drought had a large effect", approved], ["."]);
  await ok(asProf.rpc("open_comment_thread", {
    p_thread_id: threadId, p_section_id: intro, p_base_version: 4, p_client_id: "e2e-prof",
    p_steps: [{ stepType: "addMark", mark: comment, from: 1, to: 5 }], p_content: commented, p_body: "How much rain?",
  }));
  await ok(asStudent.rpc("reply_to_thread", { p_thread_id: threadId, p_body: "=40 mm a month" }));
  await ok(asProf.rpc("set_thread_resolved", { p_thread_id: threadId, p_resolved: true }));

  const addSource = async (name: string, authors: string, year: number) =>
    (await ok(asStudent.rpc("add_source", { p_project_id: projectId, p_kind: "url", p_title: name, p_authors: authors, p_year: year, p_link: "https://example.org/soil", p_file_path: null as never })))!;
  const good = await addSource("Soil microbes after drought", "Okafor, N.", 2021);
  const doubtful = await addSource("A page nobody signed", "", 2019);
  await ok(asProf.rpc("review_source", { p_source_id: good, p_status: "approved", p_note: "" }));
  await ok(asProf.rpc("review_source", { p_source_id: doubtful, p_status: "questioned", p_note: "Who wrote this?" }));

  // Opening the page generates nothing, and neither does requesting the file's address.
  await viewPage(prof, projectPath);
  await expect(prof.getByRole("heading", { level: 1, name: "Viva package" })).toBeVisible();
  expect((await prof.request.get(`${projectPath}/viva/package`)).status()).toBe(405);
  expect((await prof.request.post(`${projectPath}/viva/package`, { headers: { "sec-fetch-site": "cross-site" } })).status()).toBe(403);
  expect(await generated(asProf, projectId)).toBe(0);

  // A failure is announced, and the button still works afterwards.
  await prof.route("**/viva/package", (route) => route.abort(), { times: 1 });
  await prof.getByRole("button", { name: "Generate viva package" }).click();
  await expect(prof.getByRole("region", { name: "Generate" }).getByRole("status")).toContainText("We couldn't reach the server.");

  await prof.getByRole("button", { name: "Generate viva package" }).click();
  await expect(prof.getByRole("region", { name: "Generate" }).getByRole("status")).toContainText("Your package is ready.", { timeout: 60_000 });
  const download = async (name: RegExp) => {
    const [file] = await Promise.all([prof.waitForEvent("download"), prof.getByRole("link", { name }).click()]);
    return { name: file.suggestedFilename(), bytes: new Uint8Array(readFileSync(await file.path())) };
  };
  const pdf = await download(/Download PDF/);
  const zip = await download(/Download ZIP/);
  expect(pdf.name).toMatch(/^Viva package, Project \d+, \d{4}-\d\d-\d\d\.pdf$/);
  writeFileSync(test.info().outputPath("viva-package.zip"), zip.bytes); // kept with the results, to look at
  const files = unzipSync(zip.bytes);
  const read = (name: string) => strFromU8(files[name]);

  // One generation: the same PDF in both, and the hash of the generation's own entry everywhere.
  expect(Buffer.from(pdf.bytes).equals(Buffer.from(files["viva-package.pdf"]))).toBe(true);
  expect(await generated(asProf, projectId)).toBe(1);
  const log = (await ok(asProf.from("activity_log").select("*").eq("project_id", projectId).order("id")))!;
  const last = log.at(-1)!;
  expect(last.event_type).toBe("viva.generated");
  expect(await ok(asProf.rpc("verify_activity_chain", { p_project_id: projectId }))).toEqual([]);
  await expect(prof.getByText("The activity log is intact.")).toBeVisible();
  await expect(prof.getByTestId("latest-hash")).toHaveText(last.hash);
  const cover = pdfPages(pdf.bytes)[0].replace(/\s+/g, " ");
  expect(cover).toContain(last.hash);
  expect(cover).toContain("The activity log is intact.");
  expect(cover).toContain(`All ${log.length} entries were checked.`);
  expect(cover).toContain(title);
  expect(cover).toContain(studentEmail);
  expect(JSON.parse(read("data/chain.json"))).toMatchObject({ project_id: projectId, latest_hash: last.hash, entries: log.length, problems: [] });
  expect(JSON.parse(read("data/timeline.json")).entries.map((e: { hash: string }) => e.hash)).toEqual(log.map((e) => e.hash));
  expect(read("README.txt")).toContain(last.hash);

  // Only the approved suggestion is in the paper.
  const paper = pdfText(files["paper.pdf"]);
  expect(paper).toContain("Rain had a small effect. Drought had a large effect.");
  expect(paper).not.toContain("negligible influence");
  expect(paper).not.toContain("very big");
  expect(paper).toContain("Okafor, N. (2021). Soil microbes after drought. https://example.org/soil");
  expect(paper).not.toContain("A page nobody signed");
  expect(paper).toContain("1 source was left out: 1 questioned.");

  // Both are in the AI usage log.
  const all = pdfText(pdf.bytes);
  const aiLog = all.slice(all.indexOf("2 requests: 1 approved, 1 rejected, 0 waiting for a decision, 0 without an answer"));
  for (const part of ["negligible influence", "Drought had a large effect", "e2e-model", "clarity-7", "tighten-7", "This changes the meaning"]) expect(aiLog).toContain(part);
  expect(JSON.parse(read("data/ai-log.json"))).toMatchObject([
    { id: rejectedId, original: "small effect", suggested: "negligible influence", decision: "rejected", note: "This changes the meaning" },
    { id: approvedId, suggested: "Drought had a large effect", decision: "approved" },
  ]);

  // Comments, sources and versions.
  for (const part of ["How much rain?", "=40 mm a month", "1 thread: 1 resolved, 0 open.", "Who wrote this?", "AI suggestion approved by"]) expect(all).toContain(part);
  expect(read("data/comments.csv")).toContain(`"'=40 mm a month"`);
  expect(read("data/sources.csv")).toContain('"questioned","Who wrote this?"');
  expect(read("data/versions.csv")).toContain("AI suggestion approved");

  // Nobody else gets the page or a file, and trying isn't logged.
  const outsider = await newUserPage(browser, uniqueEmail("outsider"));
  for (const person of [student, outsider]) {
    expect((await viewPage(person, projectPath))!.status()).toBe(404);
    await expect(person.getByRole("button", { name: /viva package/ })).toHaveCount(0);
    const answer = await person.request.post(`${projectPath}/viva/package`);
    expect(answer.status()).toBe(404);
    expect(await answer.text()).not.toContain(title);
  }
  expect((await asStudent.rpc("generate_viva_package", { p_project_id: projectId })).error?.message).toContain("only a professor");
  expect(await generated(asProf, projectId)).toBe(1);
});

test("an empty project makes a package too, and each generation is a new one", async ({ browser }) => {
  const { prof, projectPath } = await createProjectWithStudent(browser);
  await viewPage(prof, projectPath);
  await prof.getByRole("button", { name: "Generate viva package" }).press("Enter");
  await expect(prof.getByTestId("latest-hash")).toHaveText(/^[0-9a-f]{64}$/, { timeout: 60_000 });
  const first = await prof.getByTestId("latest-hash").textContent();
  await prof.getByRole("button", { name: "Generate a new package" }).press("Enter");
  await expect(prof.getByTestId("latest-hash")).not.toHaveText(first!, { timeout: 60_000 });
  await expect(prof.getByRole("region", { name: "Generate" }).getByRole("status")).toContainText("Your package is ready.");
  await prof.screenshot({ path: test.info().outputPath("viva.png"), fullPage: true });
});
