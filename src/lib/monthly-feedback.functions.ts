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
    const period = periodKey();
    const existing = await admin.adminGetDoc("monthlyFeedback/" + period + "_" + user.uid);
    return {
      available: config?.enabled === true && Boolean(config?.receiverUid),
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
    const staff = await admin.adminGetDoc("adminStaff/" + receiverUid);
    if (receiver?.isAdmin !== true) {
      throw new Error("The configured feedback receiver is not an active administrator or staff member.");
    }
    const period = periodKey();
    const id = period + "_" + user.uid;
    const now = new Date().toISOString();
    await admin.adminUpdateAtomic("monthlyFeedback/" + id, (existing) => {
      if (existing) throw new Error("You have already submitted this month's feedback.");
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
    const notificationId = "monthly_feedback_" + id;
    await admin.adminSetDoc("notifications/" + receiverUid + "/items/" + notificationId, {
      id: notificationId,
      type: "monthly_feedback",
      title: "New monthly product feedback",
      body: "A user submitted a " + data.rating + "/5 rating for " + data.category + ".",
      read: false,
      createdAt: now,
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
      orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
      limit: 100,
    });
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
      const staff = await admin.adminGetDoc("adminStaff/" + data.receiverUid);
      if (receiver?.isAdmin !== true && !(staff?.active === true)) {
        throw new Error("The selected receiver is not an active administrator or staff member.");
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
