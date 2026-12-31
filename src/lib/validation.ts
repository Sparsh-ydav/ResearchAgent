export const CITATION_STYLES = ["apa", "mla", "chicago", "harvard", "ieee", "vancouver"] as const;
export type CitationStyle = (typeof CITATION_STYLES)[number];

export const CITATION_STYLE_LABELS: Record<CitationStyle, string> = {
  apa: "APA (7th)",
  mla: "MLA (9th)",
  chicago: "Chicago (author-date)",
  harvard: "Harvard",
  ieee: "IEEE",
  vancouver: "Vancouver",
};

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function isValidEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && email.length <= 254;
}

export type ProjectInput = {
  title: string;
  description: string;
  deadline: string | null;
  citation_style: CitationStyle;
};

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors<T> };

/** Validates project fields from a form. Mirrors the DB constraints so users get field-level errors. */
export function parseProjectInput(form: { get(name: string): unknown }, today = new Date(), unchanged = ""): ParseResult<ProjectInput> {
  const errors: FieldErrors<ProjectInput> = {};
  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };

  const title = str("title").trim();
  if (!title) errors.title = "Enter a title.";
  else if (title.length > 200) errors.title = "Title must be 200 characters or fewer.";

  const description = str("description").trim();
  if (description.length > 5000) errors.description = "Description must be 5,000 characters or fewer.";

  const rawDeadline = str("deadline").trim();
  let deadline: string | null = null;
  if (rawDeadline) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDeadline) || Number.isNaN(Date.parse(`${rawDeadline}T00:00:00Z`))) {
      errors.deadline = "Enter a valid date.";
    } else if (rawDeadline < today.toISOString().slice(0, 10) && rawDeadline !== unchanged) {
      errors.deadline = "Deadline can't be in the past.";
    } else {
      deadline = rawDeadline;
    }
  }

  const style = str("citation_style") || "apa";
  if (!(CITATION_STYLES as readonly string[]).includes(style)) errors.citation_style = "Choose a citation style.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { title, description, deadline, citation_style: style as CitationStyle } };
}

export function inviteUrl(siteUrl: string, token: string): string {
  return `${siteUrl.replace(/\/+$/, "")}/invite/${encodeURIComponent(token)}`;
}
