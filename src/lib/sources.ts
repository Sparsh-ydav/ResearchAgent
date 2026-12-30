import type { SourceKind, SourceStatus } from "@/lib/database.types";
import type { FieldErrors, ParseResult } from "@/lib/validation";

export const MAX_PDF_BYTES = 20 * 1024 * 1024; // same as the 'sources' bucket

export const SOURCE_STATUS_LABELS: Record<SourceStatus, string> = {
  pending: "Waiting for review",
  approved: "Approved",
  questioned: "Questioned",
};

export type SourceInput = {
  kind: SourceKind;
  title: string;
  authors: string;
  year: number | null;
  link: string | null;
};
export type SourceErrors = FieldErrors<SourceInput & { file: string }>;

export type ReviewInput = { status: Exclude<SourceStatus, "pending">; note: string };

type Form = { get(name: string): unknown };

const BLANK = "[\\s\\u0085\\u00a0\\u1680\\u2000-\\u200f\\u2028\\u2029\\u202f\\u205f\\u2060\\u3000\\ufeff]+";
const EDGES = new RegExp(`^${BLANK}|${BLANK}$`, "g");

/** Same as trim_text() in SQL: invisible characters count as blank too. */
export function trimText(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(EDGES, "") : "";
}

/** Accepts `10.x/y`, `doi:10.x/y` and doi.org links. Returns `https://doi.org/10.x/y`, or null. */
export function normalizeDoi(raw: unknown): string | null {
  let doi = trimText(raw).replace(/^doi\s*:\s*/i, "");
  try {
    const web = doi.match(/^(?:https?:\/\/)?(?:dx\.|www\.)?doi\.org\/(.*)$/i);
    if (web) doi = decodeURIComponent(web[1].replace(/[?#].*$/, ""));
    doi = doi.replace(/[.,;]+$/, ""); // punctuation copied along from a reference list
    if (!/^10\.\d{4,9}\/\S+$/.test(doi)) return null;
    // Old DOIs contain characters such as < and #, which mean something else in a web address.
    const link = `https://doi.org/${encodeURI(doi).replace(/#/g, "%23").replace(/\?/g, "%3F")}`;
    return link.length <= 2000 ? link : null;
  } catch {
    return null; // a stray % or half a surrogate pair
  }
}

/** A plain http(s) address, or null. An address without a scheme gets https. */
export function normalizeUrl(raw: unknown): string | null {
  const text = trimText(raw);
  if (!text || /\s/.test(text)) return null;
  const href = safeHref(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  return href && href.length <= 2000 && /^[^.]+(\.[^.]+)+$/.test(new URL(href).hostname) ? href : null;
}

/**
 * The address to put in an href, or null if it isn't safe to link. Stored links are checked again
 * when shown: only http(s), and no user:password@ part, which can disguise where a link goes.
 */
export function safeHref(link: string | null): string | null {
  try {
    const url = new URL(link ?? "");
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function parseSourceInput(form: Form, today = new Date()): { ok: true; value: SourceInput } | { ok: false; errors: SourceErrors } {
  const errors: SourceErrors = {};

  const kind = form.get("kind") as SourceKind;
  if (!["pdf", "doi", "url"].includes(kind)) errors.kind = "Choose what to add.";

  const title = trimText(form.get("title"));
  if (!title) errors.title = "Enter a title.";
  else if (title.length > 500) errors.title = "Title must be 500 characters or fewer.";

  const authors = trimText(form.get("authors"));
  if (authors.length > 1000) errors.authors = "Authors must be 1,000 characters or fewer.";

  const rawYear = trimText(form.get("year"));
  const lastYear = today.getUTCFullYear() + 1; // papers in press carry next year's date
  const year = rawYear ? Number(rawYear) : null;
  if (year !== null && !/^\d{4}$/.test(rawYear)) errors.year = "Enter a four-digit year, such as 2019.";
  else if (year !== null && (year < 1000 || year > lastYear)) errors.year = `Enter a year between 1000 and ${lastYear}.`;

  let link: string | null = null;
  if (kind === "doi") {
    link = normalizeDoi(form.get("link"));
    if (!link) errors.link = "Enter a valid DOI, such as 10.1000/xyz123.";
  } else if (kind === "url") {
    link = normalizeUrl(form.get("link"));
    if (!link) errors.link = "Enter a full web address, such as https://example.org/paper.";
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { kind, title, authors, year, link } };
}

export function parseReviewInput(form: Form): ParseResult<ReviewInput> {
  const errors: FieldErrors<ReviewInput> = {};
  const status = form.get("status") as ReviewInput["status"];
  if (status !== "approved" && status !== "questioned") errors.status = "Choose approved or questioned.";

  const note = trimText(form.get("note"));
  if (status === "questioned" && !note) errors.note = "Add a note so the student knows what to fix.";
  else if (note.length > 2000) errors.note = "Note must be 2,000 characters or fewer.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { status, note } };
}

/** What is wrong with a chosen file, or null if it can be uploaded. */
export async function pdfProblem(file: Blob | null | undefined): Promise<string | null> {
  if (!file) return "Choose a PDF file.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_PDF_BYTES) return "That file is larger than 20 MB.";
  try {
    // Browsers guess a file's type from its name, so look inside. Readers allow the marker anywhere in the first 1,024 bytes.
    const start = new TextDecoder("latin1").decode(await file.slice(0, 1024).arrayBuffer());
    return start.includes("%PDF-") ? null : "That file isn't a PDF.";
  } catch {
    return "That file couldn't be read. Choose it again.";
  }
}

/** Shows a PDF in the browser and names it after the source if it is saved. */
export function pdfDisposition(title: string): string {
  const name = Array.from(title.replace(/[\p{C}\p{Z}\\/:*?"<>|]+/gu, " ").trim())
    .slice(0, 100)
    .join("")
    .replace(/^[.\s]+|[.\s]+$/g, "");
  const file = `${name || "source"}.pdf`;
  const ascii = file.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\x20-\x7e]|[%"\\]/g, "_");
  const encoded = encodeURIComponent(file).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
