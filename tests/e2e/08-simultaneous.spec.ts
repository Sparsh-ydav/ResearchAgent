import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { createProjectWithStudent, test } from "./helpers";

// What happens when things happen at the same moment. pgTAP runs in one transaction and can't show
// this, so these tests call the database's functions as signed-in people would.

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;

/** The database, as whoever is signed in on a page. */
async function clientFor(page: Page) {
  const cookies = await page.context().cookies();
  return createBrowserClient<Database>(URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    isSingleton: false,
    cookies: { getAll: () => cookies, setAll: () => {} },
  });
}
type Client = Awaited<ReturnType<typeof clientFor>>;

const mark = (type: string, id: string) => ({ type, attrs: { id } });
const step = { stepType: "replace", from: 1, to: 1 };
const paper = (...content: Json[]) => ({ type: "doc", content: [{ type: "paragraph", content }] });

async function section(client: Client, projectId: string, position = 2) {
  const { data } = await client.from("sections").select("*").eq("project_id", projectId).eq("position", position).single();
  return data!;
}

test("limits and final decisions hold when requests arrive together", async ({ browser }) => {
  const { prof, student, projectId } = await createProjectWithStudent(browser);
  const [professor, writer] = [await clientFor(prof), await clientFor(student)];
  const { id: sectionId } = await section(writer, projectId);

  // 30 marked passages, asked about all at once.
  const ids = Array.from({ length: 30 }, () => randomUUID());
  const saved = await writer.rpc("save_section_steps", {
    p_section_id: sectionId,
    p_base_version: 0,
    p_client_id: "test",
    p_steps: [step],
    p_content: paper(...ids.map((id, i) => ({ type: "text", text: `passage ${i} `, marks: [mark("suggestion", id)] }))),
  });
  expect(saved.data).toMatchObject({ status: "saved" });
  const asked = await Promise.all(
    ids.map((id, i) => writer.rpc("request_ai_suggestion", { p_request_id: id, p_section_id: sectionId, p_kind: "clarity", p_original: `passage ${i} ` })),
  );
  expect(asked.filter((r) => !r.error)).toHaveLength(20);
  for (const { error } of asked) if (error) expect(error.message).toMatch(/reached 20 suggestions/);

  // The server's key records one answer, however often it is sent.
  const [id] = ids.filter((_, i) => !asked[i].error);
  const server = createClient<Database>(URL, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const record = { p_request_id: id, p_suggested: "words", p_model: "m", p_prompt_version: "v" };
  expect((await writer.rpc("record_ai_suggestion", record)).error?.code).toBe("42501");
  const recorded = await Promise.all([1, 2, 3].map(() => server.rpc("record_ai_suggestion", record)));
  expect(recorded.filter((r) => !r.error)).toHaveLength(1);

  // Only the first decision counts.
  const decided = await Promise.all(
    Array.from({ length: 6 }, () => professor.rpc("decide_ai_suggestion", { p_suggestion_id: id, p_decision: "rejected", p_note: "" })),
  );
  expect(decided.filter((r) => !r.error)).toHaveLength(1);
  for (const { error } of decided) if (error) expect(error.message).toMatch(/already been decided/);
});

test("everyone working at once causes no deadlock, lost edit or broken log", async ({ browser }) => {
  const { prof, student, projectId } = await createProjectWithStudent(browser);
  const [professor, writer] = [await clientFor(prof), await clientFor(student)];
  const errors: string[] = [];
  let saves = 0;
  let comments = 0;

  const check = (result: { error: { code?: string; message: string } | null }) => {
    // Refusals that a race makes legitimate. Anything else, such as 40P01 (deadlock), fails the test.
    if (result.error && !/has changed since|nothing has changed|has no text|reopen this thread|only a professor can reopen/.test(result.error.message)) {
      errors.push(`${result.error.code} ${result.error.message}`);
    }
  };
  const edit = async (position: number) => {
    const s = await section(writer, projectId, position);
    const r = await writer.rpc("save_section_steps", { p_section_id: s.id, p_base_version: s.version, p_client_id: "w", p_steps: [step], p_content: paper({ type: "text", text: `text ${randomUUID()}` }) });
    check(r);
    if (r.data?.status === "saved") saves++;
  };
  // An edit that arrives first wins, so a comment tries again on the newer text.
  const comment = async (client: Client, position: number, tries = 5): Promise<void> => {
    const s = await section(client, projectId, position);
    const text = (s.content as { content: { content?: { text: string }[] }[] }).content[0].content?.map((n) => n.text).join("");
    if (!text) return;
    const id = randomUUID();
    const r = await client.rpc("open_comment_thread", { p_thread_id: id, p_section_id: s.id, p_base_version: s.version, p_client_id: "c", p_steps: [{ stepType: "addMark", mark: mark("comment", id), from: 1, to: 1 + text.length }], p_content: paper({ type: "text", text, marks: [mark("comment", id)] }), p_body: "x" });
    // Refused when the section already carries another comment's mark, which this simple edit would drop.
    if (r.error?.message.includes("select some text")) return;
    check(r);
    if (r.data?.status !== "saved") return tries > 1 ? comment(client, position, tries - 1) : undefined;
    comments++;
    await Promise.all([
      professor.rpc("reply_to_thread", { p_thread_id: id, p_body: "a" }).then(check),
      writer.rpc("reply_to_thread", { p_thread_id: id, p_body: "b" }).then(check),
      professor.rpc("set_thread_resolved", { p_thread_id: id, p_resolved: true }).then(check),
      writer.rpc("mark_thread_read", { p_thread_id: id }).then(check),
    ]);
  };
  const status = async (position: number) => {
    const s = await section(professor, projectId, position);
    check(await professor.rpc("set_section_status", { p_section_id: s.id, p_status: "approved", p_version: s.version }));
  };
  const version = async (position: number) => {
    const s = await section(writer, projectId, position);
    check(await writer.rpc("save_section_version", { p_section_id: s.id, p_version: s.version }));
  };
  const move = async (client: Client, position: number, to: number) => check(await client.rpc("move_section", { p_section_id: (await section(client, projectId, position)).id, p_position: to }));

  for (let round = 0; round < 12; round++) {
    await Promise.all([
      edit(1), edit(2), edit(2), edit(3), edit(4),
      comment(professor, 1), comment(writer, 2), comment(professor, 3),
      status(1), status(2), version(2), version(3), move(writer, 1, 5), move(professor, 4, 2),
      writer.rpc("add_section", { p_project_id: projectId, p_title: `Extra ${round}` }).then(check),
      professor.rpc("generate_viva_package", { p_project_id: projectId }).then(check),
    ]);
  }
  expect(errors).toEqual([]);
  expect(saves).toBeGreaterThan(12);
  expect(comments).toBeGreaterThan(0);

  expect((await professor.rpc("verify_activity_chain", { p_project_id: projectId })).data).toEqual([]);
  const { data: sections } = await writer.from("sections").select("id, position, version").eq("project_id", projectId).order("position");
  expect(sections!.map((s) => s.position)).toEqual(sections!.map((_, i) => i + 1));
  for (const s of sections!) {
    const { data: steps } = await writer.from("section_steps").select("version").eq("section_id", s.id).order("version");
    expect(steps!.map((x) => x.version)).toEqual(Array.from({ length: s.version }, (_, i) => i + 1));
  }
});
