import { describe, expect, it } from "vitest";
import { couldBeDeviceCommand } from "./gate";

describe("device command gate", () => {
  it("lets ordinary conversation go straight to normal chat", () => {
    for (const text of [
      "Can you open a business account for me?",
      "How do I call customer service?",
      "Write a message for my teacher.",
      "Explain camera settings.",
      "How can I share a file?",
      "Tell me about location tracking on phones",
      "I need help texting my landlord politely so he replies",
    ]) {
      expect(couldBeDeviceCommand(text), text).toBe(false);
    }
  });

  it("recognises clear, intentional device commands", () => {
    for (const text of ["Turn on the torch.", "Call Mum.", "Open Settings", "set an alarm for 6am"]) {
      expect(couldBeDeviceCommand(text), text).toBe(true);
    }
  });
});
