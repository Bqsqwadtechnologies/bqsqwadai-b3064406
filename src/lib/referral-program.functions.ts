/**
 * Referral program RPC surface.
 *
 * Thin wrappers only: every rule (points, limits, ranks, rewards, admin
 * permission) is enforced inside `referral-program.server.ts`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

async function requireUser(idToken: string) {
  const admin = await import("./firebase-admin.server");
  return admin.verifyIdToken(idToken);
}

async function requireAdmin(idToken: string) {
  const user = await requireUser(idToken);
  if (!user.isAdmin) throw new Error("Forbidden: administrator access required");
  return user;
}

/** Everything the referral dashboard renders for the signed-in user. */
export const getMyReferralProgram = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const engine = await import("./referral-program.server");
    const shared = await import("./referral-program");
    const config = await engine.getReferralConfig();
    const profile = await engine.ensureReferralProfile(user);
    const [tasks, claims, rewards, events, notifications, daily, weekly, monthly, allTime] =
      await Promise.all([
        engine.listTasks(true),
        engine.listMyClaims(user.uid),
        engine.listRewards({ uid: user.uid, limit: 50 }),
        engine.listEvents(user.uid, 40),
        engine.listNotifications(user.uid, 20),
        engine.listLeaderboard({ period: "daily", limit: 50 }),
        engine.listLeaderboard({ period: "weekly", limit: 50 }),
        engine.listLeaderboard({ period: "monthly", limit: 100 }),
        engine.listLeaderboard({ period: "allTime", limit: 100 }),
      ]);
    const level = shared.levelFor(config.levels, profile.points, profile.subscribedReferrals);
    return {
      config,
      profile,
      link: shared.referralLink(profile.code),
      level: { name: level.level.name, index: level.index, next: level.next },
      tasks,
      claims,
      rewards,
      events,
      notifications,
      leaderboards: { daily, weekly, monthly, allTime },
      myRanks: {
        daily: daily.find((r) => r.uid === profile.uid)?.rank ?? 0,
        weekly: weekly.find((r) => r.uid === profile.uid)?.rank ?? 0,
        monthly: monthly.find((r) => r.uid === profile.uid)?.rank ?? 0,
        allTime: allTime.find((r) => r.uid === profile.uid)?.rank ?? 0,
      },
    };
  });

/** Link a new account to the code it arrived with. Safe to call repeatedly. */
export const claimReferral = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), code: z.string().trim().min(4).max(32) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const engine = await import("./referral-program.server");
    await engine.ensureReferralProfile(user);
    return engine.attachReferralCode({
      inviteeUid: user.uid,
      inviteeEmail: user.email,
      code: data.code,
    });
  });

export const completeReferralTask = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), taskId: z.string().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const engine = await import("./referral-program.server");
    await engine.ensureReferralProfile(user);
    return engine.completeTask({ uid: user.uid, taskId: data.taskId });
  });

/* -------------------------------------------------------------------------- */
/* Admin                                                                       */
/* -------------------------------------------------------------------------- */

export const getReferralAdminState = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), search: z.string().max(80).optional() }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    const [config, stats, profiles, tasks, rewards, periods, monthly] = await Promise.all([
      engine.getReferralConfig(true),
      engine.adminStats(),
      engine.searchReferralProfiles(data.search ?? "", 40),
      engine.listTasks(false),
      engine.listRewards({ limit: 200 }),
      engine.listArchivedPeriods(30),
      engine.listLeaderboard({ period: "monthly", limit: 100, forAdmin: true }),
    ]);
    return { config, stats, profiles, tasks, rewards, periods, monthly };
  });

export const saveReferralProgramConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), config: z.unknown() }).parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    return engine.saveReferralConfig(data.config, { uid: admin.uid, email: admin.email });
  });

export const saveReferralTask = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        task: z.object({
          id: z.string().optional(),
          name: z.string().min(1).max(120),
          description: z.string().max(600).optional(),
          points: z.number().int().min(0).max(100_000),
          rewardType: z.enum(["none", "credits", "cash", "tokens", "tickets", "airtime"]).optional(),
          rewardAmount: z.number().min(0).max(1_000_000).optional(),
          url: z.string().max(400).optional(),
          startsAt: z.string().max(40).optional(),
          endsAt: z.string().max(40).optional(),
          maxCompletions: z.number().int().min(0).max(1000).optional(),
          dailyLimit: z.number().int().min(0).max(1000).optional(),
          minLevel: z.number().int().min(1).max(10).optional(),
          verification: z.enum(["self-declared", "link-visit", "admin-review"]).optional(),
          active: z.boolean().optional(),
        }),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    return engine.upsertTask(data.task, { uid: admin.uid, email: admin.email });
  });

export const deleteReferralTask = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), id: z.string().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    await engine.deleteTask(data.id, { uid: admin.uid, email: admin.email });
    return { ok: true };
  });

export const adminIssueReferralReward = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        uid: z.string().min(1).max(128),
        type: z.enum(["credits", "cash", "tokens", "tickets", "airtime"]),
        amount: z.number().min(0.01).max(10_000_000),
        currency: z.string().min(3).max(3).optional(),
        reason: z.string().trim().min(6).max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    const reward = await engine.issueReward({
      uid: data.uid,
      type: data.type,
      amount: data.amount,
      currency: data.currency,
      reason: data.reason,
      source: "admin",
      adminUid: admin.uid,
      adminEmail: admin.email ?? undefined,
    });
    if (!reward) throw new Error("That reward type is currently disabled or the amount was invalid.");
    return reward;
  });

export const adminSetReferralRewardStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        id: z.string().min(1).max(200),
        status: z.enum(["issued", "pending", "paid", "reversed"]),
        reference: z.string().max(200).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    await engine.setRewardStatus({
      id: data.id,
      status: data.status,
      reference: data.reference,
      actor: { uid: admin.uid, email: admin.email },
    });
    return { ok: true };
  });

export const adminAdjustReferralPoints = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        uid: z.string().min(1).max(128),
        points: z.number().int().min(-1_000_000).max(1_000_000),
        reason: z.string().trim().min(6).max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    await engine.adjustPoints({
      uid: data.uid,
      points: data.points,
      reason: data.reason,
      actor: { uid: admin.uid, email: admin.email },
    });
    return { ok: true };
  });

export const adminSetReferralBlocked = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        uid: z.string().min(1).max(128),
        blocked: z.boolean(),
        reason: z.string().trim().min(6).max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    await engine.setProfileBlocked({
      uid: data.uid,
      blocked: data.blocked,
      reason: data.reason,
      actor: { uid: admin.uid, email: admin.email },
    });
    return { ok: true };
  });

export const adminSeedOfficialReferralAccounts = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    const created = await engine.seedOfficialAccounts({ uid: admin.uid, email: admin.email });
    return { created };
  });

export const adminFinaliseReferralPeriod = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        period: z.enum(["daily", "weekly", "monthly"]),
        key: z.string().max(20).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./referral-program.server");
    return engine.finalisePeriod({
      period: data.period,
      key: data.key,
      actor: { uid: admin.uid, email: admin.email },
    });
  });
