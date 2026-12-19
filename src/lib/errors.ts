// Messages raised deliberately by our SQL functions are safe to show; anything else is not.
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
];

export function friendlyDbError(err: { message?: string } | null | undefined, fallback = "Something went wrong. Please try again."): string {
  const msg = err?.message?.trim() ?? "";
  const hit = KNOWN.find((k) => msg.toLowerCase().includes(k));
  if (!hit) return fallback;
  return hit.charAt(0).toUpperCase() + hit.slice(1) + ".";
}
