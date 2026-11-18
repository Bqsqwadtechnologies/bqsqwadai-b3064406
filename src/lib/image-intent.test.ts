import { describe, expect, it } from "vitest";
import { wantsImageGeneration } from "./image-intent";

describe("wantsImageGeneration", () => {
  it("detects a poster request", () => {
    expect(wantsImageGeneration("create a poster for my event")).toBe(true);
  });
  it("detects a logo request", () => {
    expect(wantsImageGeneration("design a logo for my bakery")).toBe(true);
  });
  it("ignores a caption request about a photo", () => {
    expect(wantsImageGeneration("make a caption for this photo")).toBe(false);
  });
  it("ignores a description request about an image", () => {
    expect(wantsImageGeneration("generate a description of this image")).toBe(false);
  });
});
