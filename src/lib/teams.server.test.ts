import { describe, expect, it } from "vitest";
import { TEAM_ROLE_RANK } from "./teams";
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

 describe("existing moderator hierarchy", () => {
  it("allows moderators to perform member actions but not admin actions", () => {
    expect(TEAM_ROLE_RANK.moderator >= TEAM_ROLE_RANK.member).toBe(true);
    expect(TEAM_ROLE_RANK.moderator >= TEAM_ROLE_RANK.admin).toBe(false);
  });
  it("does not let ordinary members perform moderator actions", () => {
    expect(TEAM_ROLE_RANK.member >= TEAM_ROLE_RANK.moderator).toBe(false);
    expect(TEAM_ROLE_RANK.owner >= TEAM_ROLE_RANK.admin).toBe(true);
  });
});
