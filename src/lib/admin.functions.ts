import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

const userAction = z.object({
  idToken: z.string().min(20),
  uid: z.string().trim().min(1).max(128),
  action: z.enum(["suspend", "reactivate", "makePremium", "makeFree", "grantCredits"]),
  amount: z.number().int().min(0).max(1_000_000).optional(),
});

async function requireAdmin(idToken: string) {
  const admin = await import("./firebase-admin.server");
  const user = await admin.verifyIdToken(idToken);
  if (!user.isAdmin) throw new Error("Forbidden: administrator access required");
  return { admin, user };
}

export const getAdminOverview = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { admin } = await requireAdmin(data.idToken);
    const users = await admin.adminQuery({
      from: [{ collectionId: "users" }],
      limit: 500,
    });

    const total = users.length;
    const online = users.filter((u) => u.onlineStatus === true).length;
    const premium = users.filter((u) => u.subscriptionPlan && u.subscriptionPlan !== "free").length;
    const suspended = users.filter((u) => u.suspended === true).length;
    const credits = users.reduce((sum, u) => sum + (Number(u.credits) || 0), 0);

    const recent = [...users]
      .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
      .slice(0, 25)
      .map((u) => ({
        uid: String(u.uid ?? u.id ?? ""),
        email: String(u.email ?? ""),
        fullName: String(u.fullName ?? ""),
        subscriptionPlan: String(u.subscriptionPlan ?? "free"),
        credits: Number(u.credits) || 0,
        onlineStatus: u.onlineStatus === true,
        suspended: u.suspended === true,
        createdAt: String(u.createdAt ?? ""),
        lastLogin: String(u.lastLogin ?? ""),
      }));

    return { stats: { total, online, premium, suspended, credits }, recent };
  });

export const adminUpdateUser = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => userAction.parse(data))
  .handler(async ({ data }) => {
    const { admin, user } = await requireAdmin(data.idToken);
    const path = `users/${data.uid}`;
    const existing = await admin.adminGetDoc(path);
    if (!existing) throw new Error("User not found");

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    switch (data.action) {
      case "suspend":
        patch.suspended = true;
        break;
      case "reactivate":
        patch.suspended = false;
        break;
      case "makePremium":
        patch.subscriptionPlan = "premium";
        break;
      case "makeFree":
        patch.subscriptionPlan = "free";
        break;
      case "grantCredits":
        patch.credits = (Number(existing.credits) || 0) + (data.amount ?? 0);
        break;
    }
    await admin.adminSetDoc(path, patch);
    await admin.adminSetDoc(`adminLogs/${crypto.randomUUID()}`, {
      actorUid: user.uid,
      actorEmail: user.email ?? "",
      targetUid: data.uid,
      action: data.action,
      amount: data.amount ?? 0,
      createdAt: new Date(),
    });
    return { ok: true };
  });