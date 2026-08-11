import { describe, expect, it } from "vitest";
import { orchestrate } from "@/lib/orchestrator";

const cases: Array<[string, "device" | "model" | "clarify"]> = [
  ["Call Daddy.", "device"],
  ["Call Mom", "device"],
  ["Dial 08012345678", "device"],
  ["Call 08012345678", "device"],
  ["Please ring John", "device"],
  ["Ring John", "device"],
  ["Call it a day.", "model"],
  ["Call me later.", "model"],
  ["Call me when you arrive.", "model"],
  ["Ring the bell.", "model"],
  ["Ring the alarm.", "model"],
  ["Dial it back.", "model"],
  ["Can you call this a problem?", "model"],
  ["What does call mean?", "model"],
  ["What does the word call mean?", "model"],
  ["Phone home.", "clarify"],
  ["Call him.", "clarify"],
];

describe("call intent", () => {
  for (const [input, expected] of cases) {
    it(`${input} -> ${expected}`, () => {
      expect(orchestrate(input, "chat").kind).toBe(expected);
    });
  }
  it("resolves a pronoun from context", () => {
    const plan = orchestrate("Call him.", "chat", {
      recentText: "Who is Daddy? That's your saved contact named Daddy.",
    });
    expect(plan.kind).toBe("device");
  });
});
