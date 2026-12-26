import { describe, expect, it } from "vitest";
import {
  activityNotifies,
  belongsToWorkspace,
  deepLinkTab,
  defaultNotifyPrefs,
  normalizeNotifyPrefs,
  shouldNotify,
  taskStopNotice,
  topicForActivity,
  workspaceIdFromLink,
  workspaceNotificationsLink,
} from "./codron-notify";

describe("BQ-Codron notification preferences", () => {
  it("defaults to everything on", () => {
    const p = defaultNotifyPrefs();
    expect(p.muted).toBe(false);
    expect(Object.values(p.topics).every(Boolean)).toBe(true);
  });
  it("normalizes junk input to the defaults", () => {
    expect(normalizeNotifyPrefs(null)).toEqual(defaultNotifyPrefs());
    expect(normalizeNotifyPrefs({ muted: "yes", topics: { tasks: 0, nope: false } })).toEqual(
      defaultNotifyPrefs(),
    );
  });
  it("keeps topics that were switched off", () => {
    const p = normalizeNotifyPrefs({ topics: { activity: false } });
    expect(shouldNotify(p, "activity")).toBe(false);
    expect(shouldNotify(p, "tasks")).toBe(true);
  });
  it("mute wins over every topic", () => {
    const p = normalizeNotifyPrefs({ muted: true });
    expect(shouldNotify(p, "tasks")).toBe(false);
  });
});

describe("activity topics", () => {
  it("maps activity kinds to topics", () => {
    expect(topicForActivity("member_added")).toBe("sharing");
    expect(topicForActivity("team_removed")).toBe("sharing");
    expect(topicForActivity("published")).toBe("publishing");
    expect(topicForActivity("task_started")).toBe("activity");
  });
  it("never spreads secret changes", () => {
    expect(activityNotifies("secret_changed")).toBe(false);
    expect(activityNotifies("published")).toBe(true);
  });
});

describe("task stop notices", () => {
  it("has a notice for each stop that needs the user", () => {
    for (const r of ["done", "waiting_user", "needs_account", "out_of_credits", "time_up", "budget_reached"])
      expect(taskStopNotice(r, "Shop")).not.toBeNull();
  });
  it("stays quiet when the task just continues", () => {
    expect(taskStopNotice("continued", "Shop")).toBeNull();
    expect(taskStopNotice(null, "Shop")).toBeNull();
  });
  it("never mentions prices or the wrong product name", () => {
    for (const r of ["done", "out_of_credits", "budget_reached"]) {
      const n = taskStopNotice(r, "Shop")!;
      const text = `${n.title} ${n.body}`;
      expect(text).not.toMatch(/\d+\s*credits|price|\$/i);
      expect(text).not.toMatch(/Code Run|BQ Codron/);
    }
  });
});

describe("workspace links", () => {
  it("round-trips the workspace id", () => {
    const link = workspaceNotificationsLink("abc123XYZ");
    expect(workspaceIdFromLink(link)).toBe("abc123XYZ");
    expect(workspaceIdFromLink("/codron?ws=abc123XYZ")).toBe("abc123XYZ");
    expect(workspaceIdFromLink("/chat")).toBeNull();
    expect(workspaceIdFromLink("/codron?ws=a")).toBeNull();
  });
  it("matches notifications to their workspace", () => {
    expect(belongsToWorkspace({ workspaceId: "wsAAAA1" }, "wsAAAA1")).toBe(true);
    expect(belongsToWorkspace({ workspaceId: "wsAAAA1", link: "/codron?ws=wsBBBB2" }, "wsBBBB2")).toBe(false);
    expect(belongsToWorkspace({ link: "/codron?ws=wsBBBB2" }, "wsBBBB2")).toBe(true);
  });
  it("only opens known tabs", () => {
    expect(deepLinkTab("notifications")).toBe("notifications");
    expect(deepLinkTab("admin")).toBeNull();
  });
});
