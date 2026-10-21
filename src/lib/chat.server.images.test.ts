import { describe, expect, it } from "vitest";
import { compactMessages } from "./chat.server";

describe("shared chat image history", () => {
  it("keeps HTTPS image URLs and normalizes legacy imageUrl into a standard file part", () => {
    const imageUrl = "https://firebasestorage.googleapis.com/v0/b/example/o/generated.png?alt=media&token=test";
    const saved = JSON.parse(compactMessages([{
      id: "assistant-1",
      role: "assistant",
      content: "Image generated.",
      imageUrl,
      parts: [{ type: "text", text: "Image generated." }],
    }]));
    expect(saved[0].imageUrl).toBe(imageUrl);
    expect(saved[0].parts).toContainEqual({
      type: "file",
      mediaType: "image/png",
      url: imageUrl,
      filename: "Generated image.png",
    });
  });

  it("preserves an existing image file part without duplicating the legacy URL", () => {
    const imageUrl = "https://example.com/generated.png";
    const saved = JSON.parse(compactMessages([{
      id: "assistant-2",
      role: "assistant",
      imageUrl,
      parts: [{ type: "file", mediaType: "image/png", url: imageUrl, filename: "Generated image.png" }],
    }]));
    expect(saved[0].parts.filter((part: { type?: string; url?: string }) => part.type === "file" && part.url === imageUrl)).toHaveLength(1);
  });
});
