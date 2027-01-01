import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANGED, EXAMPLE, REWRITTEN, chain } from "@/app/about/chain";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { MOTTO, MOTTO_HASH } from "@/components/site/motto";

const PUBLIC = ["/about", "/help", "/privacy", "/terms"];

describe("fingerprints on the public pages", () => {
  it("shows the real fingerprint of the motto in the footer", () => {
    expect(createHash("sha256").update(MOTTO).digest("hex")).toBe(MOTTO_HASH);
  });

  it("breaks the example chain from the changed entry on", () => {
    const before = chain(EXAMPLE).map((entry) => entry.hash);
    const after = chain(REWRITTEN).map((entry) => entry.hash);
    expect(after).toHaveLength(before.length);
    before.forEach((hash, i) => {
      if (i < CHANGED) expect(after[i]).toBe(hash);
      else expect(after[i]).not.toBe(hash);
    });
  });
});

describe("help", () => {
  const ids = [...readFileSync("src/app/help/topics.tsx", "utf8").matchAll(/^ .*\bid: "([\w-]+)"/gm)].map((match) => match[1]);

  it("has one anchor for each topic", () => {
    expect(ids.length).toBeGreaterThan(20);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has the topics that other pages link to", () => {
    for (const file of ["src/app/not-found.tsx", "src/components/page-error.tsx"]) {
      const anchors = [...readFileSync(file, "utf8").matchAll(/\/help#([\w-]+)/g)].map((match) => match[1]);
      expect(anchors.length).toBeGreaterThan(0);
      anchors.forEach((id) => expect(ids).toContain(id));
    }
  });
});

describe("search engines", () => {
  it("lists and allows every public page", () => {
    const listed = sitemap().map((page) => new URL(page.url).pathname);
    expect(listed).toEqual(expect.arrayContaining(["/", ...PUBLIC]));
    const [rules] = [robots().rules].flat();
    expect(rules.allow).toEqual(expect.arrayContaining(PUBLIC));
    for (const path of listed.slice(1)) expect([rules.disallow].flat().some((no) => path.startsWith(no!) && no !== "/")).toBe(false);
  });
});
