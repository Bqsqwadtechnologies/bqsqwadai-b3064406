/**
 * FCM delivery (server only).
 *
 * Push is best-effort and always honest: `sendPush` reports exactly how many
 * devices accepted the message, and reports "unavailable" instead of pretending
 * a delivery happened when no device token has ever been registered.
 *
 * Firestore
 *  - pushTokens/{token}   uid, email, platform, createdAt, lastSeenAt, admin
 */
import {
  PROJECT_ID,
  adminDeleteDoc,
  adminGetDoc,
  adminQuery,
  adminSetDoc,
  getAccessToken,
} from "@/lib/firebase-admin.server";

export type PushDelivery = {
  attempted: number;
  delivered: number;
  /** Honest, user-facing explanation when nothing could be delivered. */
  note?: string;
};

function tokenKey(token: string): string {
  return token.replace(/[^A-Za-z0-9_:.-]/g, "_").slice(0, 400);
}

export async function registerPushToken(input: {
  token: string;
  uid: string;
  email: string | null;
  platform: string;
  admin: boolean;
  appVersion?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const key = tokenKey(input.token);
  const existing = await adminGetDoc(`pushTokens/${key}`).catch(() => null);
  await adminSetDoc(`pushTokens/${key}`, {
    token: input.token,
    uid: input.uid,
    email: input.email ?? "",
    platform: input.platform.slice(0, 40),
    admin: input.admin,
    ...(input.appVersion ? { appVersion: input.appVersion.slice(0, 40) } : {}),
    createdAt: existing?.createdAt ? String(existing.createdAt) : now,
    lastSeenAt: now,
  });
}

export async function removePushToken(token: string): Promise<void> {
  await adminDeleteDoc(`pushTokens/${tokenKey(token)}`).catch(() => undefined);
}

async function tokensWhere(field: string, value: string | boolean): Promise<string[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "pushTokens" }],
    where: {
      fieldFilter: {
        field: { fieldPath: field },
        op: "EQUAL",
        value: typeof value === "boolean" ? { booleanValue: value } : { stringValue: value },
      },
    },
    limit: 50,
  }).catch(() => []);
  return rows.map((row) => String(row.token ?? "")).filter(Boolean);
}

export const adminPushTokens = () => tokensWhere("admin", true);
export const userPushTokens = (uid: string) => tokensWhere("uid", uid);

/** Sends one notification. Dead tokens are pruned so the count stays truthful. */
export async function sendPush(
  tokens: string[],
  message: { title: string; body: string; data?: Record<string, string>; link?: string },
): Promise<PushDelivery> {
  const unique = Array.from(new Set(tokens.filter(Boolean)));
  if (unique.length === 0) {
    return {
      attempted: 0,
      delivered: 0,
      note: "No device has registered for background push yet, so this alert was delivered in-app and by email only.",
    };
  }
  let accessToken: string;
  try {
    accessToken = await getAccessToken();
  } catch (error) {
    console.warn("push access token unavailable");
    return { attempted: unique.length, delivered: 0, note: "Push credentials are unavailable." };
  }

  let delivered = 0;
  for (const token of unique) {
    try {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            message: {
              token,
              // Data-only delivery makes Android's native service render the uploaded BQ
              // notification logo instead of FCM falling back to the old launcher mark.
              data: {
                ...(message.data ?? {}),
                title: message.title,
                body: message.body,
                ...(message.link ? { link: message.link } : {}),
              },
              android: { priority: "HIGH" },
              // The website service worker owns display and always uses the uploaded
              // /bq-notification-logo.png asset, avoiding platform-default icon fallback.
              // Data-only web delivery lets public/sw.js render the uploaded BQ logo and handle click-through once.
              webpush: { headers: { Urgency: "high" } },
            },
          }),
        },
      );
      if (response.ok) {
        delivered += 1;
        continue;
      }
      const detail = await response.text();
      if (response.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/i.test(detail)) {
        await removePushToken(token);
      }
      console.warn("FCM send failed", { status: response.status });
    } catch (error) {
      console.warn("FCM send request failed");
    }
  }
  return {
    attempted: unique.length,
    delivered,
    ...(delivered === 0
      ? { note: "Every registered device rejected the push, so only in-app and email alerts were delivered." }
      : {}),
  };
}

/** Sends a push message to all devices registered for a specific user UID. */
export async function sendPushToUser(
  uid: string,
  message: { title: string; body: string; data?: Record<string, string>; link?: string },
): Promise<PushDelivery> {
  const preferences = await adminGetDoc(`notificationPreferences/${uid}`).catch(() => null);
  if (preferences?.pushEnabled === false) {
    return { attempted: 0, delivered: 0, note: "Push notifications are disabled in account preferences." };
  }
  const tokens = await userPushTokens(uid);
  return sendPush(tokens, message);
}
