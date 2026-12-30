// Messages raised deliberately by our SQL functions are safe to show; anything else is not.
// Written exactly as in supabase/migrations; tests/unit/errors.test.ts checks that none is missing.
const KNOWN = [
  "only a professor on this project can invite",
  "invalid email address",
  "that person is already a member of this project",
  "invite not found",
  "invite has already been used",
  "invite has expired",
  "this invite was sent to a different email address",
  "you are already a member of this project",
  "not authenticated",
  "not a member of this project",
  "project not found",
  "section not found",
  "a section title must be 1 to 120 characters",
  "a project can have at most 50 sections",
  "only a student on this project can edit the paper",
  "that edit is not valid or is too large",
  "that status can't be set by hand",
  "only a professor can approve a section",
  "only a professor can reopen an approved section",
  "this section has changed since you opened it",
  "this section has no text yet",
  "that DOI is not valid",
  "only a PDF source has a file",
  "a source title must be 1 to 500 characters",
  "the uploaded file was not found",
  "source not found",
  "only a professor on this project can review sources",
  "choose approved or questioned",
  "add a note so the student knows what to fix",
];

export function friendlyDbError(err: { message?: string } | null | undefined, fallback = "Something went wrong. Please try again."): string {
  const msg = err?.message?.trim() ?? "";
  const hit = KNOWN.find((k) => msg.toLowerCase().includes(k.toLowerCase()));
  if (!hit) return fallback;
  return hit.charAt(0).toUpperCase() + hit.slice(1) + ".";
}
