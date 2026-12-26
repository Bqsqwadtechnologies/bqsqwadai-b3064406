import { describe, expect, it } from "vitest";
import { codeBlocks, codeHandoffPrompt, hasProjectCode } from "./codron-handoff";

const answer = [
  "Here is your page.",
  "**index.html**",
  "```html",
  "<html>",
  "<body>Hi</body>",
  "</html>",
  "```",
  "And the script:",
  "```js app.js",
  "const a = 1;",
  "const b = 2;",
  "console.log(a + b);",
  "```",
  "Run `npm i`:",
  "```bash",
  "npm i",
  "```",
].join("\n");

describe("A22 code hand-off", () => {
  it("finds project code and file names", () => {
    const b = codeBlocks(answer);
    expect(b.map((x) => x.file)).toEqual(["index.html", "app.js"]);
    expect(b[0]!.lang).toBe("html");
    expect(hasProjectCode("Use `x` here.")).toBe(false);
    expect(hasProjectCode(answer)).toBe(true);
  });
  it("builds the request", () => {
    const p = codeHandoffPrompt(answer, { publish: true, question: "Make a page" });
    expect(p).toMatch(/publish it as a website/);
    expect(p).toContain("File index.html:");
    expect(p).toContain("What I originally asked: Make a page");
    expect(p.length).toBeLessThanOrEqual(8000);
  });
});
