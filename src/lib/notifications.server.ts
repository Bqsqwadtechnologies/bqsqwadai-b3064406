/**
 * AI task notifications (server only).
 *
 * Every finished AI task (chat reply, image, video, agent training, file
 * generation) writes one notification row for the user and — best effort —
 * delivers an FCM push so the result can be opened from the lock screen.
 *
 * Firestore
 *  - notifications/{uid}/items/{id}
 *      kind, title, body, link, read, createdAt
 *
 * Honesty rule: push delivery is best effort. When no device token exists the
 * row is still stored so the in-app notification centre stays truthful.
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
  | "system";

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  /** In-app route that opens the finished result. */
  link: string;
  read: boolean;
  createdAt: string;
};

const MAX_ROWS = 60;

function clean(value: string, max: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Stores one notification and pushes it. Never throws: a notification failure
 * must never break the AI task that produced the result.
 */
export async function notifyTaskComplete(input: {
  uid: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link?: string;
}): Promise<{ stored: boolean; pushed: number; note?: string }> {
  if (!input.uid || input.uid === "GUEST") return { stored: false, pushed: 0 };
  const id = `n_${newId().slice(0, 14)}`;
  const row: AppNotification = {
    id,
    kind: input.kind,
    title: clean(input.title, 120) || "BQ Sqwad AI",
    body: clean(input.body, 240),
    link: input.link && input.link.startsWith("/") ? input.link.slice(0, 300) : "/chat",
    read: false,
    createdAt: new Date().toISOString(),
  };

  let stored = false;
  try {
    await adminSetDoc(`notifications/${input.uid}/items/${id}`, { ...row });
    stored = true;
    void pruneNotifications(input.uid).catch(() => undefined);
  } catch (error) {
    console.error("notification store failed", error);
  }

  let pushed = 0;
  let note: string | undefined;
  try {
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
  const rows = await adminListDocs(`notifications/${uid}/items`).catch(() => []);
  return rows
    .map((row) => ({
      id: String(row.id ?? ""),
      kind: (String(row.kind ?? "system") as NotificationKind),
      title: String(row.title ?? "BQ Sqwad AI"),
      body: String(row.body ?? ""),
      link: String(row.link ?? "/chat"),
      read: row.read === true,
      createdAt: String(row.createdAt ?? ""),
    }))
    .filter((row) => row.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, Math.max(1, Math.min(limit, MAX_ROWS)));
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

/** Keeps the per-user history bounded so reads stay fast. */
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
