/**
 * BQ-Codron workspace notifications on the server.
 *
 * Notifications are stored in the normal notification inbox
 * (notifications/{uid}/items, kind "codron", with workspaceId) so they also
 * show in the bell and arrive as push notifications. Each person's choices
 * for a workspace live in codronNotifyPrefs/{uid}_{wsId} (server-only).
 */
import { adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import type { CodronActivityKind } from "@/lib/codron-access";
import {
  activityNotifies,
  belongsToWorkspace,
  normalizeNotifyPrefs,
  shouldNotify,
  taskStopNotice,
  topicForActivity,
  workspaceNotificationsLink,
  type CodronNotifyPrefs,
  type CodronNotifyTopic,
} from "@/lib/codron-notify";

const WS_ID = /^[A-Za-z0-9_-]{6,64}$/;
const UID = /^[A-Za-z0-9_-]{6,128}$/;
const prefsPath = (uid: string, wsId: string) => `codronNotifyPrefs/${uid}_${wsId}`;
/** Fan-out cap, so one busy workspace can't send hundreds of notifications at once. */
const MAX_AUDIENCE = 60;

export async function getWorkspaceNotifyPrefs(uid: string, wsId: string): Promise<CodronNotifyPrefs> {
  if (!UID.test(uid) || !WS_ID.test(wsId)) return normalizeNotifyPrefs(null);
  const row = await adminGetDoc(prefsPath(uid, wsId)).catch(() => null);
  return normalizeNotifyPrefs(row);
}

export async function saveWorkspaceNotifyPrefs(
  uid: string,
  wsId: string,
  input: unknown,
): Promise<CodronNotifyPrefs> {
  if (!UID.test(uid) || !WS_ID.test(wsId)) throw new Error("Workspace not found.");
  const next = normalizeNotifyPrefs(input);
  await adminSetDoc(
    prefsPath(uid, wsId),
    { uid, workspaceId: wsId, ...next, updatedAt: new Date().toISOString() } as never,
    false,
  );
  return next;
}

/** The owner plus every active person added directly to the workspace. */
export async function workspaceAudience(wsId: string): Promise<string[]> {
  if (!WS_ID.test(wsId)) return [];
  const ws = await adminGetDoc(`codronWorkspaces/${wsId}`).catch(() => null);
  const out = new Set<string>();
  if (ws && typeof ws.uid === "string" && ws.uid) out.add(ws.uid);
  const members = await adminQuery({
    from: [{ collectionId: "codronWorkspaceMembers" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "workspaceId" },
        op: "EQUAL",
        value: { stringValue: wsId },
      },
    },
    limit: 80,
  } as never).catch(() => [] as Record<string, unknown>[]);
  for (const m of members)
    if (m.status === "active" && typeof m.uid === "string" && m.uid) out.add(m.uid);
  return [...out].slice(0, MAX_AUDIENCE);
}

async function workspaceName(wsId: string): Promise<string> {
  const ws = await adminGetDoc(`codronWorkspaces/${wsId}`).catch(() => null);
  return typeof ws?.name === "string" && ws.name ? ws.name : "Workspace";
}

/** Send one workspace notification to each person who wants this topic. Best effort. */
export async function notifyWorkspacePeople(input: {
  workspaceId: string;
  uids: string[];
  topic: CodronNotifyTopic;
  title: string;
  body: string;
}): Promise<number> {
  const { notifyTaskComplete } = await import("@/lib/notifications.server");
  let sent = 0;
  for (const uid of [...new Set(input.uids)].slice(0, MAX_AUDIENCE)) {
    if (!UID.test(uid)) continue;
    const prefs = await getWorkspaceNotifyPrefs(uid, input.workspaceId);
    if (!shouldNotify(prefs, input.topic)) continue;
    const r = await notifyTaskComplete({
      uid,
      kind: "codron",
      title: input.title,
      body: input.body,
      link: workspaceNotificationsLink(input.workspaceId),
      workspaceId: input.workspaceId,
    }).catch(() => null);
    if (r?.stored || (r?.pushed ?? 0) > 0) sent += 1;
  }
  return sent;
}

/** Tell everyone else in the workspace about an activity-feed entry. */
export async function notifyActivity(input: {
  workspaceId: string;
  actorUid: string;
  kind: CodronActivityKind;
  text: string;
  skipUids?: string[];
}): Promise<number> {
  if (!activityNotifies(input.kind)) return 0;
  const skip = new Set([input.actorUid, ...(input.skipUids ?? [])]);
  const uids = (await workspaceAudience(input.workspaceId)).filter((u) => !skip.has(u));
  if (!uids.length) return 0;
  const name = await workspaceName(input.workspaceId);
  return notifyWorkspacePeople({
    workspaceId: input.workspaceId,
    uids,
    topic: topicForActivity(input.kind),
    title: name.slice(0, 80),
    body: input.text,
  });
}

/** A notification for one person (added, new role, removed). */
export async function notifyPerson(input: {
  workspaceId: string;
  uid: string;
  topic: CodronNotifyTopic;
  title: string;
  body: string;
}): Promise<number> {
  return notifyWorkspacePeople({ ...input, uids: [input.uid] });
}

/** An Autopilot task stopped for a reason the user should hear about. */
export async function notifyTaskStopped(input: {
  workspaceId: string;
  ownerUid: string;
  startedBy?: string | null;
  reason: string | null | undefined;
}): Promise<number> {
  const name = await workspaceName(input.workspaceId);
  const notice = taskStopNotice(input.reason, name);
  if (!notice) return 0;
  const uids = [input.ownerUid, ...(input.startedBy ? [input.startedBy] : [])];
  return notifyWorkspacePeople({ workspaceId: input.workspaceId, uids, topic: "tasks", ...notice });
}

/** This person's notifications for one workspace, newest first. */
export async function listWorkspaceNotifications(uid: string, wsId: string) {
  const { listAllNotifications } = await import("@/lib/notifications.server");
  const rows = (await listAllNotifications(uid)).filter((n) => belongsToWorkspace(n, wsId));
  return { notifications: rows, unread: rows.filter((n) => !n.read).length };
}

/** Mark some (or all) of this person's notifications for one workspace as read. */
export async function markWorkspaceNotificationsRead(uid: string, wsId: string, ids?: string[]) {
  const { listAllNotifications, markNotificationRead } = await import(
    "@/lib/notifications.server"
  );
  const wanted = ids && ids.length ? new Set(ids) : null;
  const rows = (await listAllNotifications(uid)).filter(
    (n) => !n.read && belongsToWorkspace(n, wsId) && (!wanted || wanted.has(n.id)),
  );
  let updated = 0;
  for (const n of rows) if (await markNotificationRead(uid, n.id).catch(() => false)) updated += 1;
  return { ok: true, updated };
}
