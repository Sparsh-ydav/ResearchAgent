import type { FieldErrors, ParseResult } from "./validation";

export type ProfileInput = { name: string; affiliation: string; field: string; bio: string; website: string; orcid: string };

/** Set by close_my_account() in place of the name. */
export const CLOSED_NAME = "Former member";

/** The 16 characters of an ORCID iD with its hyphens, or null. The last one is a check digit (ISO 7064 MOD 11-2). */
export function normalizeOrcid(raw: string): string | null {
  const id = raw.trim().replace(/^(https?:\/\/)?(www\.)?orcid\.org\//i, "").replace(/\/$/, "").replace(/[\s\-\u2010-\u2015]/g, "").toUpperCase();
  if (!/^\d{15}[\dX]$/.test(id)) return null;
  let total = 0;
  for (const digit of id.slice(0, 15)) total = (total + Number(digit)) * 2;
  const check = (12 - (total % 11)) % 11;
  return id[15] === (check === 10 ? "X" : String(check)) ? id.replace(/(.{4})(?=.)/g, "$1-") : null;
}

/** A web address people can open, or null. "example.org" is taken to mean https. */
export function normalizeWebsite(raw: string): string | null {
  const text = raw.trim();
  if (/\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || !/[^.]\.[^.]/.test(url.hostname)) return null;
    return url.pathname === "/" && !url.search && !url.hash ? url.origin : url.href;
  } catch {
    return null;
  }
}

/** A web address the way people say it. */
export const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");

/** Mirrors the limits of update_profile(), so each mistake is shown at its own field. */
export function parseProfileInput(form: { get(name: string): unknown }): ParseResult<ProfileInput> {
  const errors: FieldErrors<ProfileInput> = {};
  const text = (key: string) => String(form.get(key) ?? "").replace(/\r\n?/g, "\n").trim();
  const line = (key: string) => text(key).replace(/\s+/g, " ");

  const value: ProfileInput = { name: line("name"), affiliation: line("affiliation"), field: line("field"), bio: text("bio"), website: text("website"), orcid: text("orcid") };
  if (!value.name) errors.name = "Enter your name.";
  else if (value.name.length > 120) errors.name = "Your name must be 120 characters or fewer.";
  if (value.affiliation.length > 160) errors.affiliation = "Your affiliation must be 160 characters or fewer.";
  if (value.field.length > 160) errors.field = "Your field must be 160 characters or fewer.";
  if (value.bio.length > 1000) errors.bio = `Use 1,000 characters or fewer. This is ${value.bio.length.toLocaleString("en-GB")}.`;
  if (value.website) {
    const website = normalizeWebsite(value.website);
    if (!website) errors.website = "Enter a full web address, like https://example.org.";
    else if (website.length > 300) errors.website = "The address must be 300 characters or fewer.";
    else value.website = website;
  }
  if (value.orcid) {
    const orcid = normalizeOrcid(value.orcid);
    if (orcid) value.orcid = orcid;
    else errors.orcid = "That isn't a valid ORCID iD. Check it against your record at orcid.org. It has 16 characters, like 0000-0002-1825-0097.";
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export type Day = { day: string; n: number };

/** What profile_of() returns. */
export type Work = {
  projects: { id: string; title: string; role: "professor" | "student" }[];
  days: Day[];
  edits: number;
  comments: number;
  sources: number;
  reviews: number;
};

export const WEEKS = 53;
const DAY_MS = 86_400_000;

export type YearDay = Day & { week: number; weekday: number };
export type Year = {
  /** Every day of the last 53 weeks up to today. Weeks start on Monday. */
  days: YearDay[];
  /** The week each month begins in. */
  months: { week: number; label: string }[];
  total: number;
  active: YearDay[];
  busiest: YearDay | null;
};

/** Lays recorded work out by week and weekday, in UTC like the database's days. */
export function yearOf(work: Day[], today: Date): Year {
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const start = end - ((WEEKS - 1) * 7 + ((today.getUTCDay() + 6) % 7)) * DAY_MS;
  const counts = new Map(work.map(({ day, n }) => [day, n]));
  const days: YearDay[] = [];
  const months: Year["months"] = [];
  for (let at = start, i = 0; at <= end; at += DAY_MS, i++) {
    const date = new Date(at);
    const day = date.toISOString().slice(0, 10);
    const week = Math.floor(i / 7);
    days.push({ day, n: counts.get(day) ?? 0, week, weekday: i % 7 });
    if (date.getUTCDate() === 1) months.push({ week, label: date.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }) });
  }
  const active = days.filter((d) => d.n > 0);
  return {
    days,
    months,
    active,
    total: active.reduce((sum, d) => sum + d.n, 0),
    busiest: active.reduce<YearDay | null>((best, d) => (best && best.n >= d.n ? best : d), null),
  };
}

/** The amount the largest dot stands for: a round number at or above the busiest day. */
export function dotScale(busiest: number): number {
  for (let ten = 10; ; ten *= 10) for (const step of [1, 1.5, 2, 3, 4, 5, 6, 8]) if (busiest <= step * ten) return step * ten;
}

/** Three round amounts for the legend, smallest first. */
export const legendSteps = (scale: number): number[] => [1, scale / 5, scale];

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
