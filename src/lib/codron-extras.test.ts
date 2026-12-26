import { describe, expect, it } from "vitest";
import {
  CODRON_PLAN_BLOCKED_TOOLS,
  activityLabel,
  cleanProjectSettings,
  cleanSuggestions,
  devicePreset,
  isPublishIntent,
  normalizeSecretName,
  screenshotScript,
  settingsPrompt,
  starterSuggestions,
  validateSecret,
} from "./codron-extras";

describe("isPublishIntent", () => {
  it("detects explicit publish requests", () => {
    expect(isPublishIntent("Publish it now")).toBe(true);
    expect(isPublishIntent("please deploy the site")).toBe(true);
    expect(isPublishIntent("make it live")).toBe(true);
  });
  it("ignores normal requests and negations", () => {
    expect(isPublishIntent("Build a landing page for my bakery")).toBe(false);
    expect(isPublishIntent("don't publish yet, just fix the header")).toBe(false);
    expect(isPublishIntent("do not deploy")).toBe(false);
  });
});

describe("secrets", () => {
  it("normalizes names", () => {
    expect(normalizeSecretName(" stripe secret-key ")).toBe("STRIPE_SECRET_KEY");
  });
  it("validates names and values", () => {
    expect(validateSecret("API_KEY", "abc")).toBeNull();
    expect(validateSecret("1KEY", "abc")).not.toBeNull();
    expect(validateSecret("PATH", "abc")).not.toBeNull();
    expect(validateSecret("API_KEY", "")).not.toBeNull();
  });
});

describe("project settings", () => {
  it("cleans unsafe values", () => {
    const s = cleanProjectSettings({ folder: "/../app", port: 80, devCommand: "npm run dev" });
    expect(s.folder).toBe("app");
    expect(cleanProjectSettings({ outputFolder: "web/../dist" }).outputFolder).toBe("web/dist");
    expect(s.port).toBe(5173);
    expect(s.devCommand).toBe("npm run dev");
  });
  it("adds secret names but no values to the prompt", () => {
    const p = settingsPrompt(cleanProjectSettings({}), ["API_KEY"]);
    expect(p).toContain("API_KEY");
    expect(settingsPrompt(cleanProjectSettings({}), [])).toBe("");
  });
});

describe("suggestions", () => {
  it("dedupes, trims and caps at four", () => {
    expect(
      cleanSuggestions([
        "Add dark mode",
        "add dark mode",
        "x",
        "A",
        "B b b",
        "C c c",
        "D d d",
        "E e e",
      ]),
    ).toEqual(["Add dark mode", "B b b", "C c c", "D d d"]);
    expect(cleanSuggestions("nope")).toEqual([]);
  });
  it("has starters for every template and a default", () => {
    expect(starterSuggestions("phaser-game").length).toBeGreaterThan(1);
    expect(starterSuggestions("unknown").length).toBe(4);
  });
});

describe("screenshot script", () => {
  it("only captures local addresses", () => {
    expect(() => screenshotScript("https://example.com", devicePreset("phone"))).toThrow();
    const s = screenshotScript("http://localhost:5173/", devicePreset("phone"));
    expect(s).toContain('"width": 390');
    expect(s).toContain("is_mobile=True");
  });
});

it("plan mode blocks changes and labels are plain words", () => {
  expect(CODRON_PLAN_BLOCKED_TOOLS).toContain("write_file");
  expect(CODRON_PLAN_BLOCKED_TOOLS).toContain("publish_site");
  expect(activityLabel("write_file")).toBe("Wrote a file");
  expect(activityLabel("brand_new_tool")).toBe("Brand new tool");
});

describe("stored messages", () => {
  it("drops inline images before saving", async () => {
    const { stripInlineMedia } = await import("./codron-session.server");
    const big = "data:image/png;base64," + "A".repeat(5000);
    const out = stripInlineMedia([
      {
        id: "1",
        role: "user",
        parts: [
          { type: "file", mediaType: "image/png", url: big },
          { type: "text", text: "hi" },
        ],
      },
      {
        id: "2",
        role: "assistant",
        parts: [
          {
            type: "tool-screenshot_preview",
            toolCallId: "t",
            state: "output-available",
            input: {},
            output: { ok: true, image: "B".repeat(5000) },
          } as never,
        ],
      },
    ]);
    expect(out[0]!.parts[0]).toEqual({ type: "text", text: "[An image was attached here]" });
    expect((out[1]!.parts[0] as { output: { image: string } }).output.image).toBe("");
  });
});
