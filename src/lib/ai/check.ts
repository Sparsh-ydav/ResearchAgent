import type { SuggestionKind } from "@/lib/database.types";
import { AiError } from "./error";

const LINK = /\b(?:https?:\/\/|www\.|doi:\s*)\S+|\b10\.\d{4,9}\/\S+|[^\s@()<>]+@[^\s@()<>]+\.[^\s@()<>]+/giu;
const NUMBER = /(?<![\p{L}\p{N}])[-\u2212]?\p{N}+(?:[.,:/]\p{N}+)*(?:\s?[%\u2030])?|\p{N}+(?:[.,:/]\p{N}+)*/gu;
const NUMBER_WORD =
  /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundreds?|thousands?|millions?|billions?|trillions?)\b/giu;

const YEAR = String.raw`(?:\b(?:1[5-9]|20)\d\d[a-z]?\b|\bn\.\s?d\.|\b[Ii]n press\b|\b[Ff]orthcoming\b)`;
/** [1], [2-4], [@smith2020] */
const BRACKETED = /\[[^\][]*(?:\d|@)[^\][]*\]/gu;
/** (Smith, 2020; Lee, n.d.) and (Smith 12) */
const IN_PARENTHESES = new RegExp(String.raw`\([^()]*${YEAR}[^()]*\)|\((?:see |cf\. )?\p{Lu}[\p{L}'\u2019.&\s-]*,?\s(?:pp?\.\s?)?\d+(?:[-\u2013]\d+)?\)`, "gu");
/** Smith et al. (2020), Smith and Lee (2020) */
const NAME = String.raw`\p{Lu}[\p{L}'\u2019-]+`;
const NARRATIVE = new RegExp(String.raw`${NAME}(?:(?:,\s|,?\s(?:and|&)\s)${NAME})*(?:\set\sal\.?)?(?=\s\(${YEAR})`, "gu");
const ET_AL = new RegExp(String.raw`${NAME}\set\sal\b`, "gu");

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Every citation, link and number in a text, in a fixed order and without differences in spacing. */
function facts(text: string): string[][] {
  const find = (pattern: RegExp, from: string) => (from.match(pattern) ?? []).map((m) => m.replace(/\s+/gu, "").replace(/\u2212/gu, "-")).sort();
  const links = find(LINK, text).map((l) => l.replace(/[.,;:!?)\]'"\u2019\u201d]+$/u, ""));
  const rest = text.replace(LINK, " ");
  return [
    links.sort(),
    find(NUMBER, rest.replace(BRACKETED, " ")),
    find(NUMBER_WORD, rest.toLowerCase()),
    find(BRACKETED, rest),
    find(IN_PARENTHESES, rest),
    find(NARRATIVE, rest),
    find(ET_AL, rest),
  ];
}

/** How long an answer may be, compared with the passage. Short passages get some slack. */
const LENGTH: Record<SuggestionKind, [min: number, max: number]> = {
  clarity: [0.4, 1.6],
  grammar: [0.7, 1.3],
  tighten: [0.2, 1.05],
};

/** Returns the model's answer as it may be stored, or throws an AiError if it can't be trusted. */
export function checkRewrite(kind: SuggestionKind, original: string, answer: string): string {
  const rewrite = answer.trim();
  if (!rewrite) throw new AiError("The AI gave an empty answer. Please try again.");
  if (rewrite === original.trim()) throw new AiError("The AI found nothing to change in this passage.");

  // Line breaks, control characters, and invisible ones that could hide or reorder text.
  const hidden = /[\p{Cc}\u2028\u2029\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufffd]/gu;
  const allowed = new Set(original.match(hidden));
  const markup = /\*\*|__|`|^#{1,6}\s|^[-*\u2022]\s|<\/?[a-z][^>]*>/giu;
  const marked = new Set(original.match(markup));
  if (/[\r\n]/.test(rewrite) || (rewrite.match(hidden) ?? []).some((c) => !allowed.has(c)) || (rewrite.match(markup) ?? []).some((m) => !marked.has(m))) {
    throw new AiError("The AI's answer wasn't a plain paragraph, so it was discarded. Please try again.");
  }

  const [min, max] = LENGTH[kind];
  if (rewrite.length > original.length * max + 40 || rewrite.length < original.length * min - 40) {
    throw new AiError("The AI's answer was much longer or shorter than your text, so it was discarded. Please try again.");
  }

  const before = facts(original);
  if (!facts(rewrite).every((found, i) => same(found, before[i]))) {
    throw new AiError("The AI changed a citation, number or link, so its answer was discarded. Try again, or select a different passage.");
  }
  return rewrite;
}
