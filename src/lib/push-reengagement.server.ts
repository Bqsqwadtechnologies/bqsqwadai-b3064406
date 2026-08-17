import { adminGetDoc, adminSetDoc, adminQuery } from "@/lib/firebase-admin.server";
import { recordIncident } from "@/lib/monitoring.server";

export type ReEngagementType = "inactivity_1d" | "inactivity_3d" | "inactivity_7d" | "system_announcement";

const COOLDOWNS: Record<ReEngagementType, number> = {
  inactivity_1d: 24 * 60 * 60 * 1000,
  inactivity_3d: 72 * 60 * 60 * 1000,
  inactivity_7d: 168 * 60 * 60 * 1000,
  system_announcement: 12 * 60 * 60 * 1000,
};

/**
 * Checks if a user is eligible for a re-engagement notification and sends it.
 * This should be triggered by a cron job or background process.
 */
export async function processReEngagements() {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  
  try {
    // Find users inactive for at least 24 hours
    const inactiveUsers = await adminQuery({
      from: [{ collectionId: "users" }],
      where: {
        fieldFilter: { 
          field: { fieldPath: "lastLogin" }, 
          op: "LESS_THAN_OR_EQUAL", 
          value: { stringValue: yesterday.toISOString() } 
        }
      },
      limit: 100
    });

    for (const user of inactiveUsers) {
      const uid = String(user.uid || user.id);
      await triggerInactivityNotification(uid, user);
    }
  } catch (error) {
    console.error("[re-engagement] Scan failed", error);
  }
}

async function triggerInactivityNotification(uid: string, profile: Record<string, any>) {
  const lastLogin = new Date(profile.lastLogin).getTime();
  const now = Date.now();
  const daysInactive = (now - lastLogin) / (24 * 60 * 60 * 1000);
  
  let type: ReEngagementType | null = null;
  let message = "";
  
  if (daysInactive >= 7) {
    type = "inactivity_7d";
    message = "It's been a while! Come back and see what's new in BQ Sqwad AI. 🚀";
  } else if (daysInactive >= 3) {
    type = "inactivity_3d";
    message = "We haven't seen you in a few days. Ready to continue where you left off?";
  } else if (daysInactive >= 1) {
    type = "inactivity_1d";
    message = "Hey 👋 BQ Sqwad AI is here whenever you're ready to get back to work.";
  }

  if (!type) return;

  // Check frequency limits & history
  const historyKey = `reEngagements/${uid}_${type}`;
  const existing = await adminGetDoc(historyKey);
  
  if (existing) {
    const lastSent = new Date(existing.sentAt).getTime();
    if (now - lastSent < COOLDOWNS[type]) return; // Still in cooldown
    if (Number(existing.count ?? 0) >= 3) return; // Cap notifications per cycle
  }

  try {
    const { sendPushToUser } = await import("./push.server");
    const sent = await sendPushToUser(uid, {
      title: "BQ Sqwad AI",
      body: message,
      link: "https://bqsqwadai.com/dashboard",
      data: { kind: "re-engagement", type }
    });

    if (sent.delivered > 0) {
      await adminSetDoc(historyKey, {
        uid,
        type,
        sentAt: new Date().toISOString(),
        count: (Number(existing?.count) || 0) + 1,
      });
      
      // Also add to in-app notification center
      await adminSetDoc(`notifications/${uid}_${Date.now()}`, {
        uid,
        title: "Welcome back?",
        message,
        type: "re-engagement",
        read: false,
        createdAt: new Date().toISOString()
      });
    }
  } catch (error) {
    console.error(`[re-engagement] Failed to send to ${uid}`, error);
  }
}
