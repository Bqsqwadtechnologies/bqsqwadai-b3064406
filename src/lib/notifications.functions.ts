/**
 * Notification centre server functions. Thin wrappers only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const auth = z.object({ idToken: z.string().min(20) });

export const listMyNotifications = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.parse(data))
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    const user = await verifyIdToken(data.idToken);
    const { listNotifications } = await import("@/lib/notifications.server");
    const items = await listNotifications(user.uid, 40);
    return { items, unread: items.filter((n) => !n.read).length };
  });

export const markNotificationSeen = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    auth.extend({ id: z.string().trim().min(3).max(80) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    const user = await verifyIdToken(data.idToken);
    const { markNotificationRead } = await import("@/lib/notifications.server");
    return { ok: await markNotificationRead(user.uid, data.id) };
  });

export const markAllNotificationsSeen = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.parse(data))
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    const user = await verifyIdToken(data.idToken);
    const { markAllNotificationsRead } = await import("@/lib/notifications.server");
    return { changed: await markAllNotificationsRead(user.uid) };
  });

const preferenceInput = auth.extend({
  inAppEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  mutedKinds: z.array(z.enum([
    "chat", "image", "video", "video-edit", "file", "training", "system",
    "team_invite", "team_join", "team_message", "task", "sales", "plan", "credits", "codron",
  ])).max(15).optional(),
});

export const getMyNotificationPreferences = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.parse(data))
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    const user = await verifyIdToken(data.idToken);
    const { getNotificationPreferences } = await import("@/lib/notifications.server");
    return getNotificationPreferences(user.uid);
  });

export const saveMyNotificationPreferences = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => preferenceInput.parse(data))
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    const user = await verifyIdToken(data.idToken);
    const { saveNotificationPreferences } = await import("@/lib/notifications.server");
    return saveNotificationPreferences(user.uid, {
      ...(data.inAppEnabled === undefined ? {} : { inAppEnabled: data.inAppEnabled }),
      ...(data.pushEnabled === undefined ? {} : { pushEnabled: data.pushEnabled }),
      ...(data.mutedKinds === undefined ? {} : { mutedKinds: data.mutedKinds }),
    });
  });
