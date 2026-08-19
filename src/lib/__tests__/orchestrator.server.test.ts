import { describe, it, expect } from "vitest";
import { planOrchestration } from "../orchestrator.server";

describe("planOrchestration", () => {
  it("should default to model for text only", async () => {
    const plan = await planOrchestration({ text: "hello", hasFile: false });
    expect(plan.steps[0].tool).toBe("model");
  });

  it("should select file tool when hasFile is true", async () => {
    const plan = await planOrchestration({ text: "summarize", hasFile: true });
    expect(plan.steps[0].tool).toBe("file");
  });
});
