import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

describe("generated file model routing", () => {
  it("forces file-generation chat requests through BQ-7-Star", async () => {
    const route = await readFile(new URL("../src/routes/api/chat.ts", import.meta.url), "utf8");
    const studio = await readFile(new URL("../src/lib/studio.server.ts", import.meta.url), "utf8");
    expect(route).toContain("fileGenerationIntent");
    expect(route).toMatch(/isDedicatedFeatureMode \|\| fileGenerationIntent[\s\S]*?\? "bq-7-star"/);
    expect(studio).toContain('modelKey: "bq-7-star" | "bq-codron" = "bq-7-star"');
  });

  it("uses the canonical per-file generation rules for fixed file fees", async () => {
    const pricing = await readFile(new URL("../src/lib/feature-pricing.server.ts", import.meta.url), "utf8");
    expect(pricing).toContain('"file_generation_docx": "file.docx"');
    expect(pricing).toContain('"file_generation_xlsx": "file.xlsx"');
    expect(pricing).toContain('"file_generation_csv": "file.csv"');
    expect(pricing).toContain('listGenerationRules()');
    expect(pricing).not.toContain('adminAdvancedOptions/capability_');
  });
});
