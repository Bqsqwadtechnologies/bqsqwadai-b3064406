import { createServerFn } from "@tanstack/react-start";
import { verifyIdToken } from "@/lib/firebase-admin.server";
import * as b from "@/lib/admin-broadcast.server";

async function auth(idToken: string) {
  if (!idToken) throw new Error("Please sign in again.");
  return verifyIdToken(idToken);
}

export const adminCreateBroadcast = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  title: string;
  body: string;
  link?: string;
  requireAcknowledge?: boolean;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return b.createBroadcast(user, data);
});

export const userAcknowledgeBroadcast = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  broadcastId: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return b.acknowledgeBroadcast(user.uid, data.broadcastId);
});

export const userBlockingBroadcasts = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return b.getBlockingBroadcasts(user.uid);
});
