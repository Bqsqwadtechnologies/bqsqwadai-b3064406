import { describe, it, expect } from "vitest";
import { classifyAssistantSize } from "../assistant.server";

describe("classifyAssistantSize", () => {
  it("should classify short input", () => {
    expect(classifyAssistantSize(100, "normal")).toBe("short");
  });
  it("should classify long input", () => {
    expect(classifyAssistantSize(7000, "normal")).toBe("long");
  });
  it("should classify complex input", () => {
    expect(classifyAssistantSize(100, "complex")).toBe("complex");
  });
});
