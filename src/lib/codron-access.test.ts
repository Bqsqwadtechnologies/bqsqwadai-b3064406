import { describe, expect, it } from "vitest";
import {
  CODRON_ACTION_PERMISSION,
  activityText,
  emailKey,
  higherRole,
  isAssignableRole,
  normalizeEmail,
  normalizeSpendLimit,
  permissionForAction,
  roleCan,
  roleFromTeam,
  rolePermissions,
} from "./codron-access";

describe("BQ-Codron sharing roles", () => {
  it("viewers can only look", () => {
    expect(roleCan("viewer", "view")).toBe(true);
    for (const p of [
      "chat",
      "edit",
      "run",
      "publish",
      "secrets",
      "manage_people",
      "delete",
    ] as const)
      expect(roleCan("viewer", p)).toBe(false);
  });
  it("editors build and publish but don't manage people, secrets or accounts", () => {
    expect(roleCan("editor", "chat")).toBe(true);
    expect(roleCan("editor", "publish")).toBe(true);
    expect(roleCan("editor", "secrets")).toBe(false);
    expect(roleCan("editor", "accounts")).toBe(false);
    expect(roleCan("editor", "manage_people")).toBe(false);
  });
  it("admins do everything except delete; owners can delete", () => {
    expect(roleCan("admin", "manage_people")).toBe(true);
    expect(roleCan("admin", "accounts")).toBe(true);
    expect(roleCan("admin", "delete")).toBe(false);
    expect(roleCan("owner", "delete")).toBe(true);
    expect(roleCan(null, "view")).toBe(false);
    expect(rolePermissions("owner")).toHaveLength(10);
  });
  it("every workspace action has a permission and unknown actions need the owner", () => {
    expect(permissionForAction("tree")).toBe("view");
    expect(permissionForAction("write")).toBe("edit");
    expect(permissionForAction("publish")).toBe("publish");
    expect(permissionForAction("github_push")).toBe("accounts");
    expect(permissionForAction("secret_set")).toBe("secrets");
    expect(permissionForAction("something_new")).toBe("delete");
    expect(Object.keys(CODRON_ACTION_PERMISSION).length).toBeGreaterThanOrEqual(29);
  });
  it("team viewers stay viewers; other team members get the team's role", () => {
    expect(roleFromTeam("viewer", "admin")).toBe("viewer");
    expect(roleFromTeam("member", "editor")).toBe("editor");
    expect(roleFromTeam("owner", "viewer")).toBe("viewer");
    expect(higherRole("viewer", "editor")).toBe("editor");
    expect(higherRole(null, "viewer")).toBe("viewer");
  });
  it("validates emails, roles and limits", () => {
    expect(normalizeEmail("  Jo@Example.COM ")).toBe("jo@example.com");
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(emailKey("jo@example.com")).toBe(emailKey("jo@example.com"));
    expect(emailKey("jo@example.com")).not.toBe(emailKey("al@example.com"));
    expect(emailKey("jo@example.com")).toMatch(/^e[a-z0-9]+$/);
    expect(isAssignableRole("owner")).toBe(false);
    expect(isAssignableRole("editor")).toBe(true);
    expect(normalizeSpendLimit("")).toBeNull();
    expect(normalizeSpendLimit(-3)).toBeNull();
    expect(normalizeSpendLimit(12.345)).toBe(12.35);
    expect(normalizeSpendLimit(5e9)).toBe(1_000_000);
  });
  it("writes plain activity lines", () => {
    expect(activityText("member_added", "Ada", "Jo as Editor")).toBe("Ada added Jo as Editor");
    expect(activityText("member_left", "Jo")).toBe("Jo left the workspace");
  });
});

describe("AI-only files (owner rule)", () => {
  it("refuses manual writes and terminal commands for every person", async () => {
    const m = await import("./codron-access");
    expect(m.CODRON_USERS_CAN_EDIT_FILES).toBe(false);
    for (const a of ["write", "run", "background"]) expect(m.personMayCallAction(a)).toBe(false);
    for (const a of ["read", "tree", "preview", "publish", "restore", "comment_add"])
      expect(m.personMayCallAction(a)).toBe(true);
    expect(m.CODRON_AI_ONLY_MESSAGE).toMatch(/BQ-Codron/);
  });
});
