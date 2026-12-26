/**
 * BQ-Codron workspace notifications (pure, shared by the website and mirrored
 * in the Android app's CodronNotify.kt).
 *
 * Every person with access to a workspace has a Notifications tab in it. It
 * lists the notifications for that workspace (tasks that finished or need
 * them, sharing changes, publishes and teammates' work) and lets them choose
 * which topics they want, or mute the workspace completely. Notifications are
 * free and never mention prices.
 */
import type { CodronActivityKind } from "./codron-access";

export type CodronNotifyTopic = "tasks" | "sharing" | "publishing" | "activity";

export const CODRON_NOTIFY_TOPICS: CodronNotifyTopic[] = [
  "tasks",
  "sharing",
  "publishing",
  "activity",
];

export const CODRON_NOTIFY_TOPIC_LABEL: Record<CodronNotifyTopic, string> = {
  tasks: "Tasks",
  sharing: "Sharing and roles",
  publishing: "Publishing",
  activity: "Teammates' work",
};

export const CODRON_NOTIFY_TOPIC_DESCRIPTION: Record<CodronNotifyTopic, string> = {
  tasks: "When BQ-Codron finishes a task, needs your answer or pauses.",
  sharing: "When people or teams are added, removed or get a new role.",
  publishing: "When the site goes live, is updated or taken offline.",
  activity: "When someone starts a task, restores a version or changes settings.",
};

export type CodronNotifyPrefs = {
  /** Mute everything from this workspace. */
  muted: boolean;
  topics: Record<CodronNotifyTopic, boolean>;
};

export function defaultNotifyPrefs(): CodronNotifyPrefs {
  return {
    muted: false,
    topics: { tasks: true, sharing: true, publishing: true, activity: true },
  };
}

/** Accept stored or client input and always return a complete, valid set. */
export function normalizeNotifyPrefs(raw: unknown): CodronNotifyPrefs {
  const out = defaultNotifyPrefs();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as { muted?: unknown; topics?: unknown };
  out.muted = r.muted === true;
  if (r.topics && typeof r.topics === "object") {
    const t = r.topics as Record<string, unknown>;
    for (const topic of CODRON_NOTIFY_TOPICS) if (t[topic] === false) out.topics[topic] = false;
  }
  return out;
}

export function shouldNotify(prefs: CodronNotifyPrefs, topic: CodronNotifyTopic): boolean {
  return !prefs.muted && prefs.topics[topic] !== false;
}

/** Which topic an activity-feed entry belongs to. */
export function topicForActivity(kind: CodronActivityKind): CodronNotifyTopic {
  switch (kind) {
    case "member_added":
    case "member_role":
    case "member_removed":
    case "member_left":
    case "team_added":
    case "team_role":
    case "team_removed":
      return "sharing";
    case "published":
    case "unpublished":
      return "publishing";
    default:
      return "activity";
  }
}

/** Activity that is worth a notification to the other people in the workspace. */
export function activityNotifies(kind: CodronActivityKind): boolean {
  // Secret changes stay in the activity feed only, so their names are not spread around.
  return kind !== "secret_changed";
}

/** Plain-language notice when an Autopilot task stops; null when no notice is needed. */
export function taskStopNotice(
  reason: string | null | undefined,
  workspaceName: string,
): { title: string; body: string } | null {
  const ws = `“${(workspaceName || "your workspace").slice(0, 80)}”`;
  switch (reason) {
    case "done":
      return { title: "BQ-Codron finished your task", body: `The task in ${ws} is complete. Open it to see what was built.` };
    case "waiting_user":
      return { title: "BQ-Codron needs your answer", body: `The task in ${ws} is waiting for you to reply.` };
    case "needs_account":
      return { title: "BQ-Codron needs an account", body: `The task in ${ws} is waiting for you to connect an account or pick the free option.` };
    case "out_of_credits":
      return { title: "Task paused: out of credits", body: `The task in ${ws} paused. Top up and press Continue to carry on.` };
    case "time_up":
      return { title: "Task paused: time limit reached", body: `The task in ${ws} reached its time limit. Press Continue to keep going.` };
    case "budget_reached":
      return { title: "Task paused: limit reached", body: `The task in ${ws} reached its limit. Press Continue to keep going.` };
    default:
      return null;
  }
}

/** Link that opens a workspace straight on its Notifications tab. */
export function workspaceNotificationsLink(workspaceId: string): string {
  return `/codron?ws=${encodeURIComponent(workspaceId)}&tab=notifications`;
}

/** Workspace id inside a /codron?ws=<id> link, or null. */
export function workspaceIdFromLink(link: string | null | undefined): string | null {
  const m = /^\/codron\?(?:[^#]*&)?ws=([A-Za-z0-9_-]{6,64})(?:[&#]|$)/.exec(String(link ?? ""));
  return m ? m[1] : null;
}

/** True when a stored notification belongs to this workspace. */
export function belongsToWorkspace(
  n: { workspaceId?: string | null; link?: string | null },
  workspaceId: string,
): boolean {
  if (n.workspaceId) return n.workspaceId === workspaceId;
  return workspaceIdFromLink(n.link) === workspaceId;
}

/** Workspace tabs a link may open directly (website and app use the same names). */
export const CODRON_DEEP_LINK_TABS = [
  "agent",
  "code",
  "terminal",
  "preview",
  "changes",
  "publish",
  "versions",
  "tools",
  "search",
  "notifications",
  "console",
] as const;

export function deepLinkTab(raw: string | null | undefined): string | null {
  const t = String(raw ?? "");
  return (CODRON_DEEP_LINK_TABS as readonly string[]).includes(t) ? t : null;
}
