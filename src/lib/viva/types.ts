import type { Database, DiffLine, MemberRole, SuggestionDecision, SuggestionKind } from "@/lib/database.types";

type Tables = Database["public"]["Tables"];
type Row<T extends keyof Tables> = Omit<Tables[T]["Row"], "project_id">;

export type Person = { id: string; name: string; email: string | null; role: MemberRole; joined_at: string; left_at?: string };
export type LogEntry = Row<"activity_log">;
export type ChainProblem = { id: number; problem: string };
export type Version = Omit<Row<"section_versions">, "content" | "diff"> & { diff: DiffLine[] };
export type Comment = { id: string; author_id: string; body: string; created_at: string };
export type Thread = Row<"comment_threads"> & { comments: Comment[] };
export type AiEntry = {
  id: string;
  section_id: string;
  kind: SuggestionKind;
  original: string;
  requested_by: string;
  requested_at: string;
  suggested: string | null;
  model: string | null;
  prompt_version: string | null;
  answered_at: string | null;
  decision: SuggestionDecision | null;
  note: string | null;
  decided_by: string | null;
  decided_at: string | null;
};

/** What generate_viva_package() returns. */
export type VivaData = {
  generated_at: string;
  generated_by: string;
  project: Tables["projects"]["Row"];
  people: Person[];
  timeline: LogEntry[];
  chain: { problems: ChainProblem[]; entries: number; latest_hash: string };
  sources: Row<"sources">[];
  sections: Row<"sections">[];
  versions: Version[];
  ai: AiEntry[];
  comments: Thread[];
  /** Texts that don't follow from their recorded edits. Added by the server; see verify.ts. */
  text_problems?: string[];
};

/** data/chain.json in the ZIP. The page shows it beside the downloads. */
export type ChainResult = {
  project_id: string;
  generated_at: string;
  entries: number;
  latest_hash: string;
  problems: ChainProblem[];
  text_problems: string[];
};

