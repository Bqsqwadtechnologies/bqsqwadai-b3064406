/**
 * Admin broadcast notifications.
 *
 * When requireAcknowledge is true, each user must open/tap the notification
 * before chat is unlocked (blocking overlay until acknowledgements/{uid}/{id}).
 */
import {
  adminGetDoc,
  adminListDocs,
  adminQuery,
  adminSetDoc,
  type VerifiedUser,
} from "@/lib/firebase-admin.server";
import { newId } from "@/lib/business.server";
import { notifyTaskComplete } from "@/lib/notifications.server";

const now = () => new Date().toISOString();

export async function createBroadcast(
  admin: VerifiedUser,
  input: {
    title: string;
    body: string;
    link?: string;
    requireAcknowledge?: boolean;
  },
) {
  if (!admin.isAdmin) throw new Error("Admin only.");
  const id = newId();
  const record = {
    title: input.title.slice(0, 160),
    body: input.body.slice(0, 2000),
    link: input.link?.startsWith("/") ? input.link.slice(0, 300) : "/chat",
    requireAcknowledge: input.requireAcknowledge === true,
    createdBy: admin.uid,
    createdAt: now(),
  };
  await adminSetDoc(`adminBroadcasts/${id}`, record as never, false);
  broadcastCache = null;

  // Fan-out best-effort to known user profiles (bounded).
  const users = await adminListDocs("users").catch(() => []);
  let sent = 0;
  for (const row of users.slice(0, 5000)) {
    const uid = String(row.id ?? "");
    if (!uid) continue;
    void notifyTaskComplete({
      uid,
      kind: "system",
      title: record.title,
      body: record.body,
      link: record.link,
    }).catch(() => undefined);
    sent += 1;
  }
  return { id, sent, ...record };
}

export async function acknowledgeBroadcast(uid: string, broadcastId: string) {
  const doc = await adminGetDoc(`adminBroadcasts/${broadcastId}`);
  if (!doc) throw new Error("Notification not found.");
  await adminSetDoc(`broadcastAcknowledgements/${uid}_${broadcastId}`, {
    uid,
    broadcastId,
    acknowledgedAt: now(),
  } as never, false);
  return { ok: true };
}

// The broadcast list is the same for every user: cache it for 2 minutes per
// server instance instead of listing the collection on every user's poll.
let broadcastCache: { rows: Array<Record<string, unknown>>; until: number } | null = null;
async function listBroadcastsCached(): Promise<Array<Record<string, unknown>>> {
  const now = Date.now();
  if (broadcastCache && broadcastCache.until > now) return broadcastCache.rows;
  const rows = (await adminListDocs("adminBroadcasts").catch(() => [])) as Array<Record<string, unknown>>;
  broadcastCache = { rows, until: now + 2 * 60_000 };
  return rows;
}

/** Returns unacknowledged broadcasts that block the UI. */
export async function getBlockingBroadcasts(uid: string) {
  const broadcasts = await listBroadcastsCached();
  const blocking = [];
  for (const b of broadcasts) {
    if (b.requireAcknowledge !== true) continue;
    const id = String(b.id ?? "");
    if (!id) continue;
    const ack = await adminGetDoc(`broadcastAcknowledgements/${uid}_${id}`);
    if (ack) continue;
    blocking.push({
      id,
      title: String(b.title ?? ""),
      body: String(b.body ?? ""),
      link: String(b.link ?? "/chat"),
      createdAt: String(b.createdAt ?? ""),
    });
  }
  return blocking.sort((a, c) => c.createdAt.localeCompare(a.createdAt));
}
