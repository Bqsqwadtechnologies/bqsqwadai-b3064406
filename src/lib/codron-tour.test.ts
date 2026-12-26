import { describe, expect, it } from "vitest";
import { CODRON_TOUR, clampStep, shouldShowTour } from "./codron-tour";

describe("first-run tour", () => {
  it("shows once and not for viewers", () => {
    expect(shouldShowTour(null, true)).toBe(true);
    expect(shouldShowTour("done", true)).toBe(false);
    expect(shouldShowTour(null, false)).toBe(false);
  });
  it("uses real tab names and clamps steps", () => {
    for (const s of CODRON_TOUR) expect(["agent", "code", "preview", "changes", "publish"]).toContain(s.tab);
    expect(clampStep(-3)).toBe(0);
    expect(clampStep(99)).toBe(CODRON_TOUR.length - 1);
  });
});
