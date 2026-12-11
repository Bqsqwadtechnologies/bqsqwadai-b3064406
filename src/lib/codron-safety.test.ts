import { describe, expect, it } from "vitest";
import { scrubVendor, writeFile, TRUNCATION_MARKER } from "./daytona.server";

describe("BQ-Codron workspace safety", () => {
  it("keeps user file names and content that mention daytona", () => {
    expect(scrubVendor("assets/daytona_car.png src/daytona-track.ts")).toBe(
      "assets/daytona_car.png src/daytona-track.ts",
    );
    expect(scrubVendor("Daytona 500 race results")).toBe("Daytona 500 race results");
  });
  it("hides the vendor home path and API hosts", () => {
    expect(scrubVendor("/home/daytona/workspace/app.ts")).toBe("/home/user/workspace/app.ts");
    expect(scrubVendor("see https://app.daytona.io/api/sandbox")).toBe(
      "see https://api.workspace.internal/sandbox",
    );
  });
  it("refuses to save a shortened file over the full one", async () => {
    await expect(
      writeFile("https://toolbox.invalid", "big.json", `{"a":1}${TRUNCATION_MARKER}`),
    ).rejects.toThrow(/too large to edit/);
  });
});
