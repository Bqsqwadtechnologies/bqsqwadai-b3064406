/**
 * AI task + product notifications (server only).
 *
 * Firestore: notifications/{uid}/items/{id}
 * Push is best effort; in-app history is always stored.
 */
import {
  adminDeleteDoc,
  adminGetDoc,
  adminListDocs,
  adminSetDoc,
} from "@/lib/firebase-admin.server";
import { newId } from "@/lib/credits.server";
import { sendPushToUser } from "@/lib/push.server";

export type NotificationKind =
  | "chat"
  | "image"
  | "video"
  | "video-edit"
  | "file"
  | "training"
  | "system"
  | "team_invite"
  | "team_join"
  | "team_message"
  | "task"
  | "sales"
  | "plan"
  | "credits"
  | "codron";

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: string;
  /** BQ-Codron workspace this notification belongs to, when there is one. */
  workspaceId?: string;
};

const MAX_ROWS = 60;

const NOTIFICATION_KINDS: NotificationKind[] = [
  "chat", "image", "video", "video-edit", "file", "training", "system",
  "team_invite", "team_join", "team_message", "task", "sales", "plan", "credits", "codron",
];

export type NotificationPreferences = {
  inAppEnabled: boolean;
  pushEnabled: boolean;
  mutedKinds: NotificationKind[];
};

export async function getNotificationPreferences(uid: string): Promise<NotificationPreferences> {
  const row = await adminGetDoc("notificationPreferences/" + uid).catch(() => null);
  const muted = Array.isArray(row?.mutedKinds)
    ? row.mutedKinds.filter((kind): kind is NotificationKind =>
        typeof kind === "string" && NOTIFICATION_KINDS.includes(kind as NotificationKind),
      )
    : [];
  return {
    inAppEnabled: row?.inAppEnabled !== false,
    pushEnabled: row?.pushEnabled !== false,
    mutedKinds: [...new Set(muted)],
  };
}

export async function saveNotificationPreferences(
  uid: string,
  input: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  if (!uid || uid === "GUEST") throw new Error("Sign in is required.");
  const current = await getNotificationPreferences(uid);
  const mutedKinds = input.mutedKinds === undefined
    ? current.mutedKinds
    : [...new Set(input.mutedKinds.filter((kind): kind is NotificationKind =>
        typeof kind === "string" && NOTIFICATION_KINDS.includes(kind as NotificationKind),
      ))];
  const next: NotificationPreferences = {
    inAppEnabled: input.inAppEnabled === undefined ? current.inAppEnabled : input.inAppEnabled === true,
    pushEnabled: input.pushEnabled === undefined ? current.pushEnabled : input.pushEnabled === true,
    mutedKinds,
  };
  await adminSetDoc("notificationPreferences/" + uid, { ...next, updatedAt: new Date().toISOString() });
  return next;
}


function clean(value: string, max: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

export async function notifyTaskComplete(input: {
  uid: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link?: string;
  workspaceId?: string;
}): Promise<{ stored: boolean; pushed: number; note?: string }> {
  if (!input.uid || input.uid === "GUEST") return { stored: false, pushed: 0 };
  const preferences = await getNotificationPreferences(input.uid);
  if (preferences.mutedKinds.includes(input.kind)) return { stored: false, pushed: 0 };
  const id = `n_${newId().slice(0, 14)}`;
  const row: AppNotification = {
    id,
    kind: input.kind,
    title: clean(input.title, 120) || "BQ Sqwad AI",
    body: clean(input.body, 240),
    link: input.link && input.link.startsWith("/") ? input.link.slice(0, 300) : "/chat",
    read: false,
    createdAt: new Date().toISOString(),
    ...(input.workspaceId && /^[A-Za-z0-9_-]{6,64}$/.test(input.workspaceId)
      ? { workspaceId: input.workspaceId }
      : {}),
  };

  let stored = false;
  if (preferences.inAppEnabled) {
    try {
      await adminSetDoc(`notifications/${input.uid}/items/${id}`, { ...row });
      stored = true;
      // Pruning lists every stored notification; doing it on 1 in 10 writes keeps
      // the list bounded without a full read on every new notification.
      if (Math.random() < 0.1) void pruneNotifications(input.uid).catch(() => undefined);
    } catch (error) {
      console.error("notification store failed");
    }
  }

  let pushed = 0;
  let note: string | undefined;
  if (preferences.pushEnabled) try {
    const delivery = await sendPushToUser(input.uid, {
      title: row.title,
      body: row.body,
      link: row.link,
      data: { kind: row.kind, notificationId: id, link: row.link },
    });
    pushed = delivery.delivered;
    if (delivery.note) note = delivery.note;
  } catch (error) {
    console.error("notification push failed", error);
    note = "Push delivery failed; the alert is available in the app.";
  }

  return { stored, pushed, ...(note ? { note } : {}) };
}

export async function listNotifications(uid: string, limit = 40): Promise<AppNotification[]> {
  return (await listAllNotifications(uid)).slice(0, Math.max(1, Math.min(limit, MAX_ROWS)));
}

/** Every stored notification (at most MAX_ROWS are kept), newest first. */
export async function listAllNotifications(uid: string): Promise<AppNotification[]> {
  const rows = await adminListDocs(`notifications/${uid}/items`).catch(() => []);
  return rows
    .map((row) => ({
      id: String(row.id ?? ""),
      kind: String(row.kind ?? "system") as NotificationKind,
      title: String(row.title ?? "BQ Sqwad AI"),
      body: String(row.body ?? ""),
      link: String(row.link ?? "/chat"),
      read: row.read === true,
      createdAt: String(row.createdAt ?? ""),
      ...(typeof row.workspaceId === "string" && row.workspaceId
        ? { workspaceId: row.workspaceId }
        : {}),
    }))
    .filter((row) => row.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function markNotificationRead(uid: string, id: string): Promise<boolean> {
  const path = `notifications/${uid}/items/${id.replace(/[^A-Za-z0-9_-]/g, "")}`;
  const existing = await adminGetDoc(path).catch(() => null);
  if (!existing) return false;
  await adminSetDoc(path, { ...existing, read: true });
  return true;
}

export async function markAllNotificationsRead(uid: string): Promise<number> {
  const rows = await listNotifications(uid, MAX_ROWS);
  let changed = 0;
  for (const row of rows) {
    if (row.read) continue;
    await adminSetDoc(`notifications/${uid}/items/${row.id}`, { ...row, read: true }).catch(
      () => undefined,
    );
    changed += 1;
  }
  return changed;
}

async function pruneNotifications(uid: string): Promise<void> {
  const rows = await adminListDocs(`notifications/${uid}/items`).catch(() => []);
  if (rows.length <= MAX_ROWS) return;
  const sorted = rows
    .map((row) => ({ id: String(row.id ?? ""), createdAt: String(row.createdAt ?? "") }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const row of sorted.slice(MAX_ROWS)) {
    await adminDeleteDoc(`notifications/${uid}/items/${row.id}`).catch(() => undefined);
  }
}
