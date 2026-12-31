import type { ChainResult } from "./types";

/** Files the page reads back out of the ZIP. */
export const PACKAGE_PDF = "viva-package.pdf";
export const CHAIN_JSON = "data/chain.json";

/** Name for a downloaded file, without extension: "Viva package, Soil microbes, 2026-12-30". */
export function downloadName(title: string, generatedAt: string): string {
  const safe = Array.from(title.replace(/[\p{C}\p{Z}\\/:*?"<>|.]+/gu, " ").trim()).slice(0, 80).join("").trim();
  return ["Viva package", safe, generatedAt.slice(0, 10)].filter(Boolean).join(", ");
}

export function chainHeadline({ problems }: Pick<ChainResult, "problems">): string {
  const n = problems.length;
  return n ? `The activity log has ${n} ${n === 1 ? "problem" : "problems"}.` : "The activity log is intact.";
}

export function chainDetail({ problems, entries }: Pick<ChainResult, "problems" | "entries">): string {
  return problems.length
    ? "At least one entry was changed, removed or put out of order after it was written."
    : `All ${entries.toLocaleString("en-GB")} entries were checked. Each hash matches its entry and the one before it.`;
}

export function textHeadline(problems: string[]): string {
  const n = problems.length;
  return n ? `${n} ${n === 1 ? "text doesn’t" : "texts don’t"} match the recorded edits.` : "Every text matches its recorded edits.";
}
