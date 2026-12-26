import { describe, expect, it } from "vitest";
import { formatHits, groupHits, parseSearch, searchProblem, searchScript } from "./codron-search";

describe("code search", () => {
  it("quotes the query and skips heavy folders", () => {
    const s = searchScript("it's here");
    expect(s).toContain(`-e 'it'\\''s here'`);
    expect(s).toContain("--exclude-dir=node_modules");
    expect(s).toContain(" -F ");
    expect(s).toContain(" -i ");
    expect(searchScript("a", { regex: true, matchCase: true })).toMatch(/-rnIH -E -m 20/);
    expect(searchScript("a", { glob: "*.tsx", folder: "app" })).toContain(
      "--include='*.tsx' -e 'a' -- 'app'",
    );
  });

  it("explains bad searches in plain words", () => {
    expect(searchProblem("  ")).toMatch(/Type/);
    expect(searchProblem("a", { glob: "$(rm)" })).toMatch(/pattern/);
    expect(searchProblem("a", { folder: "../etc" })).toMatch(/inside/);
    expect(searchProblem("(", { regex: true })).toMatch(/isn't valid/);
    expect(searchProblem("(")).toBeNull();
  });

  it("reads grep output and groups it by file", () => {
    const hits = parseSearch("./src/a.ts:3:  const x = 1\n./src/a.ts:9:x()\nsrc/b.ts:1:x:y\nnoise");
    expect(hits).toHaveLength(3);
    expect(hits[2]).toEqual({ path: "src/b.ts", line: 1, text: "x:y" });
    expect(groupHits(hits).map((g) => g.hits.length)).toEqual([2, 1]);
    expect(formatHits(hits)).toMatch(/^3 matches in 2 files/);
    expect(formatHits([])).toBe("No matches.");
  });
});
