import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const token = z.string().min(20);
const periodKey = () => new Date().toISOString().slice(0, 7);

async function verified(idToken: string) {
  const admin = await import("@/lib/firebase-admin.server");
  return { admin, user: await admin.verifyIdToken(idToken) };
}

export const getMonthlyFeedbackState = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token }).parse(data))
  .handler(async ({ data }) => {
    const { admin, user } = await verified(data.idToken);
    const config = await admin.adminGetDoc("adminAdvancedOptions/monthlyFeedback");
    const receiverUid = String(config?.receiverUid || "");
    const receiver = receiverUid ? await admin.adminGetDoc("users/" + receiverUid) : null;
    const period = periodKey();
    const existing = await admin.adminGetDoc("monthlyFeedback/" + period + "_" + user.uid);
    return {
      available: config?.enabled === true && receiver?.isAdmin === true,
      submitted: Boolean(existing),
      period,
      title: String(config?.campaignTitle || "Monthly feedback"),
      message: String(config?.campaignMessage || "Tell us how BQ Sqwad AI worked for you this month."),
    };
  });

export const submitMonthlyFeedback = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    idToken: token,
    rating: z.number().int().min(1).max(5),
    category: z.enum(["chat", "teams", "business", "organization", "media", "other"]),
    comment: z.string().trim().max(1200).default(""),
  }).parse(data))
  .handler(async ({ data }) => {
    const { admin, user } = await verified(data.idToken);
    const config = await admin.adminGetDoc("adminAdvancedOptions/monthlyFeedback");
    const receiverUid = String(config?.receiverUid || "");
    if (config?.enabled !== true || !receiverUid) throw new Error("Monthly feedback is not open right now.");
    const receiver = await admin.adminGetDoc("users/" + receiverUid);
    if (receiver?.isAdmin !== true) {
      throw new Error("The configured feedback receiver is not an administrator.");
    }
    const period = periodKey();
    const id = period + "_" + user.uid;
    const now = new Date().toISOString();
    const existing = await admin.adminGetDoc("monthlyFeedback/" + id);
    if (!existing) {
      try {
        await admin.adminUpdateAtomic("monthlyFeedback/" + id, (current) => {
          if (current) throw new Error("duplicate_monthly_feedback");
          return {
            patch: {
              id,
              period,
              uid: user.uid,
              email: user.email || "",
              receiverUid,
              rating: data.rating,
              category: data.category,
              comment: data.comment.slice(0, 1200),
              status: "new",
              createdAt: now,
              updatedAt: now,
            },
            result: true,
          };
        });
      } catch (error) {
        // A concurrent retry may have committed the unique monthly record.
        // Re-read it and finish notification delivery idempotently.
        const committed = await admin.adminGetDoc("monthlyFeedback/" + id);
        if (!committed || committed.uid !== user.uid) throw error;
      }
    } else if (existing.uid !== user.uid) {
      throw new Error("Feedback record ownership conflict.");
    }

    // Keep delivery bound to the recipient captured on the immutable
    // submission, even if an administrator changes the campaign recipient
    // before a failed notification write is retried.
    const committed = existing || await admin.adminGetDoc("monthlyFeedback/" + id);
    if (!committed || committed.uid !== user.uid) {
      throw new Error("Feedback submission could not be confirmed.");
    }
    const deliveryReceiverUid = String(committed.receiverUid || receiverUid);
    const deliveryReceiver = await admin.adminGetDoc("users/" + deliveryReceiverUid);
    if (deliveryReceiver?.isAdmin !== true) {
      throw new Error("The assigned feedback receiver is no longer an administrator.");
    }

    // Deterministic notification ID makes delivery safely retryable if the
    // first notification write failed after the feedback record committed.
    const notificationId = "monthly_feedback_" + id;
    await admin.adminSetDoc("notifications/" + deliveryReceiverUid + "/items/" + notificationId, {
      id: notificationId,
      type: "monthly_feedback",
      title: "New monthly product feedback",
      body: "A user submitted a " + committed.rating + "/5 rating for " + committed.category + ".",
      read: false,
      createdAt: committed.createdAt || now,
      deepLink: "/admin",
    });
    return { ok: true, period };
  });

export const getMonthlyFeedbackAdminConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token }).parse(data))
  .handler(async ({ data }) => {
    const { admin, user } = await verified(data.idToken);
    if (!user.isAdmin) throw new Error("Admin access required.");
    const config = await admin.adminGetDoc("adminAdvancedOptions/monthlyFeedback") || {};
    const submissions = await admin.adminQuery({
      from: [{ collectionId: "monthlyFeedback" }],
      where: { fieldFilter: { field: { fieldPath: "receiverUid" }, op: "EQUAL", value: { stringValue: user.uid } } },
      limit: 100,
    });
    submissions.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    return {
      enabled: config.enabled === true,
      receiverUid: String(config.receiverUid || ""),
      campaignTitle: String(config.campaignTitle || "Monthly feedback"),
      campaignMessage: String(config.campaignMessage || "Tell us how BQ Sqwad AI worked for you this month."),
      submissions: submissions.map((item) => ({
        id: String(item.id || ""),
        period: String(item.period || ""),
        email: String(item.email || ""),
        rating: Number(item.rating || 0),
        category: String(item.category || "other"),
        comment: String(item.comment || ""),
        status: String(item.status || "new"),
        createdAt: String(item.createdAt || ""),
      })),
    };
  });

export const saveMonthlyFeedbackAdminConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    idToken: token,
    enabled: z.boolean(),
    receiverUid: z.string().trim().max(160),
    campaignTitle: z.string().trim().min(2).max(100),
    campaignMessage: z.string().trim().min(2).max(500),
  }).parse(data))
  .handler(async ({ data }) => {
    const { admin, user } = await verified(data.idToken);
    if (!user.isAdmin) throw new Error("Admin access required.");
    if (data.enabled && !data.receiverUid) throw new Error("Choose an admin feedback receiver.");
    if (data.receiverUid) {
      const receiver = await admin.adminGetDoc("users/" + data.receiverUid);
      if (receiver?.isAdmin !== true) {
        throw new Error("The selected receiver must be an administrator.");
      }
    }
    await admin.adminSetDoc("adminAdvancedOptions/monthlyFeedback", {
      enabled: data.enabled,
      receiverUid: data.receiverUid,
      campaignTitle: data.campaignTitle,
      campaignMessage: data.campaignMessage,
      updatedBy: user.uid,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true };
  });
