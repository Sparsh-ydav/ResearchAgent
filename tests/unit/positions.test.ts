import { expect, it } from "vitest";
import { paperSchema } from "@/lib/sync/schema";

// The database works out ProseMirror positions itself (node_size() in supabase/migrations), and
// has to know which nodes are leaves. If this fails, teach node_size() and inline_nodes() the new one.
it("has no leaf nodes that the database doesn't know", () => {
  const leaves = Object.values(paperSchema.nodes).filter((type) => type.isLeaf);
  expect(leaves.map((type) => type.name).sort()).toEqual(["hardBreak", "text"]);
  expect(Object.values(paperSchema.nodes).filter((type) => type.isInline)).toHaveLength(leaves.length);
});
