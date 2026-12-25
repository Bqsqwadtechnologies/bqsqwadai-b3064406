/**
 * Native notifications and push device registration for the Android app.
 *
 * GET  /api/native/notifications → { notifications, unread }
 * POST /api/native/notifications → { action: "registerDevice" | "unregisterDevice" | "list" | "markRead" | "markAllRead", ... }
 */
import { createFileRoute } from "@tanstack/react-router";
import { nativeError, withNativeUser } from "@/lib/native-api.server";
import { readNativeJson, str } from "@/lib/native-body.server";

async function listPayload(uid: string, limit = 40) {
  const { listNotifications } = await import("@/lib/notifications.server");
  const notifications = await listNotifications(uid, limit);
  return { notifications, unread: notifications.filter((item) => !item.read).length };
}

export const Route = createFileRoute("/api/native/notifications")({
  server: {
    handlers: {
      GET: async ({ request }) => withNativeUser(request, async (user) => Response.json(await listPayload(user.uid))),
      POST: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const body = await readNativeJson(request);
          if (!body) return nativeError("Invalid JSON body.", 400);
          const action = str(body.action, 30);
          switch (action) {
            case "registerDevice": {
              const token = str(body.token, 400);
              if (token.length < 20) return nativeError("A valid device token is required.", 400);
              const { registerPushToken } = await import("@/lib/push.server");
              await registerPushToken({
                token,
                uid: user.uid,
                email: user.email,
                platform: str(body.platform, 40) || "android",
                admin: user.isAdmin,
                appVersion: str(body.appVersion, 40) || undefined,
              });
              return Response.json({ ok: true, registered: true });
            }
            case "unregisterDevice": {
              const token = str(body.token, 400);
              if (token.length < 20) return nativeError("A valid device token is required.", 400);
              const { adminGetDoc } = await import("@/lib/firebase-admin.server");
              const { removePushToken } = await import("@/lib/push.server");
              const key = token.replace(/[^A-Za-z0-9_:.-]/g, "_").slice(0, 400);
              const existing = await adminGetDoc(`pushTokens/${key}`).catch(() => null);
              if (existing && String(existing.uid ?? "") === user.uid) await removePushToken(token);
              return Response.json({ ok: true });
            }
            case "list": {
              const limit = Math.max(1, Math.min(100, Number(body.limit) || 40));
              return Response.json(await listPayload(user.uid, limit));
            }
            case "markRead": {
              const { markNotificationRead } = await import("@/lib/notifications.server");
              const ids = Array.isArray(body.ids) ? body.ids.map((id) => str(id, 80)).filter(Boolean).slice(0, 100) : [];
              const single = str(body.id, 80);
              if (single) ids.push(single);
              if (ids.length === 0) return nativeError("Notification ID is required.", 400);
              let updated = 0;
              for (const id of ids) if (await markNotificationRead(user.uid, id)) updated += 1;
              return Response.json({ ok: true, updated });
            }
            case "markAllRead": {
              const { markAllNotificationsRead } = await import("@/lib/notifications.server");
              return Response.json({ ok: true, updated: await markAllNotificationsRead(user.uid) });
            }
            default:
              return nativeError("Unknown notifications action.", 400);
          }
        }),
    },
  },
});
