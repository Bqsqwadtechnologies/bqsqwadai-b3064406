import { describe, it, expect } from "vitest";
import { sanitizeChatMessages } from "@/lib/chat-attachments";
import { couldBeDeviceCommand } from "@/lib/device/gate";

const msg = (url: string, mediaType?: string, filename = "poster.png") => [{
  id: "a1", role: "assistant",
  parts: [{ type: "file", url, ...(mediaType ? { mediaType } : {}) , filename }],
}];

describe("stored media survives reload", () => {
  it("keeps generated image served from /api/file", () => {
    const out = sanitizeChatMessages<any>(msg("/api/file/studio/u1/poster.png?t=abc&name=poster.png", "image/png"));
    expect(out[0].parts[0].type).toBe("file");
  });
  it("keeps generated video with no media type", () => {
    const out = sanitizeChatMessages<any>(msg("/api/file/studio/u1/clip.mp4?t=abc", undefined, "clip.mp4"));
    expect(out[0].parts[0].mediaType).toBe("video/mp4");
  });
  it("keeps gs:// references", () => {
    const out = sanitizeChatMessages<any>(msg("gs://bqsqwadai.firebasestorage.app/x.png"));
    expect(out[0].parts[0].type).toBe("file");
  });
  it("absolutises for the model when an origin is given", () => {
    const out = sanitizeChatMessages<any>(msg("/api/file/a.png", "image/png"), { origin: "https://bqsqwadai.com" });
    expect(out[0].parts[0].url).toBe("https://bqsqwadai.com/api/file/a.png");
  });
  it("still drops truly malformed attachments without crashing", () => {
    const out = sanitizeChatMessages<any>(msg("blob:http://x/1234"));
    expect(out[0].parts[0].type).toBe("text");
  });
});

describe("device gate", () => {
  const chat = ["Can you open a business account for me?", "How do I call customer service?",
    "What does text mean?", "Write a message to my teacher.", "Can you explain camera settings?",
    "Tell me about my location settings.", "How do I share a file?"];
  const cmds = ["Turn on my flashlight.", "Call Mum", "Open Settings", "Turn off the torch"];
  it("lets normal messages through to AI", () => chat.forEach(t => expect(couldBeDeviceCommand(t), t).toBe(false)));
  it("still detects real commands", () => cmds.forEach(t => expect(couldBeDeviceCommand(t), t).toBe(true)));
});
