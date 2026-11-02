import { describe, expect, it } from "vitest";
import { clampTeamMemberLimit } from "./teams.server";

describe("team member listing bounds", () => {
  it("supports reading up to the requested 500-member capacity", () => {
    expect(clampTeamMemberLimit(500)).toBe(500);
    expect(clampTeamMemberLimit(350)).toBe(350);
  });

  it("clamps invalid and out-of-range page sizes safely", () => {
    expect(clampTeamMemberLimit(0)).toBe(500);
    expect(clampTeamMemberLimit(-20)).toBe(1);
    expect(clampTeamMemberLimit(900)).toBe(500);
    expect(clampTeamMemberLimit(Number.NaN)).toBe(500);
  });
});
