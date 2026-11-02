/**
 * BQ SQWAD AI — Referral program engine (server only).
 *
 * Every point, rank and reward in the program is decided here. The browser
 * only ever renders what this module returns, so a user cannot mint points,
 * self-refer, replay a subscription award or claim a task twice.
 *
 * Firestore
 *  - config/referralProgram              authoritative program configuration
 *  - referralProfiles/{uid}              code, points per period, totals, level
 *  - referralCodes/{CODE}                unique code -> uid index
 *  - referralEvents/{key}                idempotency + append-only point trail
 *  - referralTasks/{id}                  admin-managed tasks
 *  - referralTaskClaims/{uid}_{task}_{n} one row per completion
 *  - referralRewards/{id}                every issued reward (all types)
 *  - referralNotifications/{id}          user-visible program notifications
 *  - referralPeriods/{type}_{key}        archived leaderboard snapshots
 */
import {
  adminDeleteDoc,
  adminGetDoc,
  adminQuery,
  adminSetDoc,
} from "@/lib/firebase-admin.server";
import { grantCredits, newId } from "@/lib/credits.server";
import { logAudit } from "@/lib/audit.server";
import {
  DEFAULT_REFERRAL_CONFIG,
  OFFICIAL_ACCOUNTS,
  levelFor,
  normaliseCode,
  normaliseReferralConfig,
  periodKey,
  type PeriodType,
  type ReferralConfig,
  type ReferralTask,
  type RewardType,
} from "@/lib/referral-program";

/* -------------------------------------------------------------------------- */
/* Configuration                                                               */
/* -------------------------------------------------------------------------- */

let cache: { value: ReferralConfig; at: number } | null = null;
const TTL = 20_000;

export async function getReferralConfig(force = false): Promise<ReferralConfig> {
  if (!force && cache && Date.now() - cache.at < TTL) return cache.value;
  const doc = await adminGetDoc("config/referralProgram").catch(() => null);
  const value = normaliseReferralConfig(doc ?? DEFAULT_REFERRAL_CONFIG);
  cache = { value, at: Date.now() };
  return value;
}

export async function saveReferralConfig(
  next: unknown,
  actor: { uid: string; email: string | null },
): Promise<ReferralConfig> {
  const value = normaliseReferralConfig(next);
  await adminSetDoc("config/referralProgram", {
    ...(value as unknown as Record<string, unknown>),
    updatedAt: new Date().toISOString(),
    updatedBy: actor.email ?? actor.uid,
  });
  cache = { value, at: Date.now() };
  await logAudit({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: "referral.config.save",
    target: "config/referralProgram",
  });
  return value;
}

/* -------------------------------------------------------------------------- */
/* Profiles                                                                    */
/* -------------------------------------------------------------------------- */

export type ReferralProfile = {
  uid: string;
  code: string;
  displayName: string;
  country: string;
  countryFlag: string;
  avatar: string;
  accountType: "USER" | "OFFICIAL_AUTOMATED";
  points: number;
  pointsDaily: number;
  pointsWeekly: number;
  pointsMonthly: number;
  dailyKey: string;
  weeklyKey: string;
  monthlyKey: string;
  referrals: number;
  subscribedReferrals: number;
  earnedCredits: number;
  earnedCash: number;
  earnedTokens: number;
  earnedTickets: number;
  earnedAirtime: number;
  previousRank: number;
  blocked: boolean;
  referredBy: string;
  createdAt: string;
  updatedAt: string;
};

const EMPTY: Omit<ReferralProfile, "uid" | "code"> = {
  displayName: "",
  country: "",
  countryFlag: "",
  avatar: "",
  accountType: "USER",
  points: 0,
  pointsDaily: 0,
  pointsWeekly: 0,
  pointsMonthly: 0,
  dailyKey: "",
  weeklyKey: "",
  monthlyKey: "",
  referrals: 0,
  subscribedReferrals: 0,
  earnedCredits: 0,
  earnedCash: 0,
  earnedTokens: 0,
  earnedTickets: 0,
  earnedAirtime: 0,
  previousRank: 0,
  blocked: false,
  referredBy: "",
  createdAt: "",
  updatedAt: "",
};

function mapProfile(r: Record<string, unknown>): ReferralProfile {
  const n = (k: string) => Number(r[k]) || 0;
  return {
    uid: String(r.uid ?? r.id ?? ""),
    code: String(r.code ?? ""),
    displayName: String(r.displayName ?? ""),
    country: String(r.country ?? ""),
    countryFlag: String(r.countryFlag ?? ""),
    avatar: String(r.avatar ?? ""),
    accountType: r.accountType === "OFFICIAL_AUTOMATED" ? "OFFICIAL_AUTOMATED" : "USER",
    points: n("points"),
    pointsDaily: n("pointsDaily"),
    pointsWeekly: n("pointsWeekly"),
    pointsMonthly: n("pointsMonthly"),
    dailyKey: String(r.dailyKey ?? ""),
    weeklyKey: String(r.weeklyKey ?? ""),
    monthlyKey: String(r.monthlyKey ?? ""),
    referrals: n("referrals"),
    subscribedReferrals: n("subscribedReferrals"),
    earnedCredits: n("earnedCredits"),
    earnedCash: n("earnedCash"),
    earnedTokens: n("earnedTokens"),
    earnedTickets: n("earnedTickets"),
    earnedAirtime: n("earnedAirtime"),
    previousRank: n("previousRank"),
    blocked: r.blocked === true,
    referredBy: String(r.referredBy ?? ""),
    createdAt: String(r.createdAt ?? ""),
    updatedAt: String(r.updatedAt ?? ""),
  };
}

function randomCodeBody(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

async function codeOwner(code: string): Promise<string | null> {
  const doc = await adminGetDoc(`referralCodes/${code.replace(/\//g, "")}`).catch(() => null);
  const uid = doc && typeof doc.uid === "string" ? doc.uid : "";
  return uid || null;
}

/** Creates the caller's referral profile and permanent unique code on demand. */
export async function ensureReferralProfile(user: {
  uid: string;
  email: string | null;
  name?: string | null;
  picture?: string | null;
}): Promise<ReferralProfile> {
  const existing = await adminGetDoc(`referralProfiles/${user.uid}`).catch(() => null);
  if (existing?.code) {
    const profile = mapProfile({ ...existing, uid: user.uid });
    return rollPeriods(profile);
  }

  const account = await adminGetDoc(`users/${user.uid}`).catch(() => null);
  let code = "";
  for (let attempt = 0; attempt < 8 && !code; attempt += 1) {
    const candidate = `BQ-${randomCodeBody()}`;
    // eslint-disable-next-line no-await-in-loop
    if (!(await codeOwner(candidate))) code = candidate;
  }
  if (!code) code = `BQ-${user.uid.slice(0, 6).toUpperCase()}`;

  const now = new Date().toISOString();
  const profile: ReferralProfile = {
    ...EMPTY,
    uid: user.uid,
    code,
    displayName:
      String(account?.username ?? account?.fullName ?? user.name ?? user.email?.split("@")[0] ?? "BQ member").slice(0, 40),
    country: String(account?.country ?? ""),
    avatar: String(account?.profilePhoto ?? user.picture ?? ""),
    dailyKey: periodKey("daily"),
    weeklyKey: periodKey("weekly"),
    monthlyKey: periodKey("monthly"),
    referredBy: String(account?.referredBy ?? ""),
    createdAt: now,
    updatedAt: now,
  };
  await adminSetDoc(`referralProfiles/${user.uid}`, profile as unknown as Record<string, unknown>);
  await adminSetDoc(`referralCodes/${code}`, { uid: user.uid, createdAt: now });
  return profile;
}

/**
 * Period counters reset lazily: the first read or write in a new day, week or
 * month zeroes that bucket. All-time points are never reset.
 */
async function rollPeriods(profile: ReferralProfile): Promise<ReferralProfile> {
  const d = periodKey("daily");
  const w = periodKey("weekly");
  const m = periodKey("monthly");
  if (profile.dailyKey === d && profile.weeklyKey === w && profile.monthlyKey === m) return profile;
  const next: ReferralProfile = {
    ...profile,
    pointsDaily: profile.dailyKey === d ? profile.pointsDaily : 0,
    pointsWeekly: profile.weeklyKey === w ? profile.pointsWeekly : 0,
    pointsMonthly: profile.monthlyKey === m ? profile.pointsMonthly : 0,
    dailyKey: d,
    weeklyKey: w,
    monthlyKey: m,
  };
  await adminSetDoc(`referralProfiles/${profile.uid}`, {
    pointsDaily: next.pointsDaily,
    pointsWeekly: next.pointsWeekly,
    pointsMonthly: next.pointsMonthly,
    dailyKey: d,
    weeklyKey: w,
    monthlyKey: m,
  });
  return next;
}

export async function getReferralProfile(uid: string): Promise<ReferralProfile | null> {
  const doc = await adminGetDoc(`referralProfiles/${uid}`).catch(() => null);
  if (!doc?.code) return null;
  return rollPeriods(mapProfile({ ...doc, uid }));
}

/* -------------------------------------------------------------------------- */
/* Points                                                                      */
/* -------------------------------------------------------------------------- */

export type ReferralEvent = {
  id: string;
  uid: string;
  points: number;
  reason: string;
  detail: string;
  createdAt: string;
};

/**
 * Award points exactly once. `key` is deterministic (join id, payment
 * reference, task claim…), so a replayed webhook or a double-clicked button can
 * never pay twice.
 */
export async function awardPoints(input: {
  uid: string;
  points: number;
  reason: string;
  detail?: string;
  key: string;
}): Promise<boolean> {
  const points = Math.round(input.points);
  if (!input.uid || points === 0) return false;
  const key = input.key.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 180);
  const existing = await adminGetDoc(`referralEvents/${key}`).catch(() => null);
  if (existing) return false;
  // Verify user still exists before awarding points
  const userCheck = await adminGetDoc(`users/${input.uid}`).catch(() => null);
  if (!userCheck) return false;

  const profile = await getReferralProfile(input.uid);
  if (!profile || profile.blocked) return false;

  await adminSetDoc(
    `referralEvents/${key}`,
    {
      uid: input.uid,
      points,
      reason: input.reason,
      detail: input.detail ?? "",
      createdAt: new Date().toISOString(),
    },
    false,
  );
  await adminSetDoc(`referralProfiles/${input.uid}`, {
    points: Math.max(0, profile.points + points),
    pointsDaily: Math.max(0, profile.pointsDaily + points),
    pointsWeekly: Math.max(0, profile.pointsWeekly + points),
    pointsMonthly: Math.max(0, profile.pointsMonthly + points),
    updatedAt: new Date().toISOString(),
  });
  return true;
}

export async function listEvents(uid: string, limit = 50): Promise<ReferralEvent[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "referralEvents" }],
    where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } },
    limit,
  });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      uid: String(r.uid ?? ""),
      points: Number(r.points) || 0,
      reason: String(r.reason ?? ""),
      detail: String(r.detail ?? ""),
      createdAt: String(r.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* -------------------------------------------------------------------------- */
/* Attribution                                                                 */
/* -------------------------------------------------------------------------- */

export async function attachReferralCode(input: {
  inviteeUid: string;
  inviteeEmail: string | null;
  code: string;
}): Promise<{ linked: boolean; reason?: string; points: number }> {
  const config = await getReferralConfig();
  if (!config.enabled) return { linked: false, reason: "disabled", points: 0 };

  const code = normaliseCode(input.code);
  const referrerUid = await codeOwner(code);
  if (!referrerUid) return { linked: false, reason: "unknown-code", points: 0 };
  if (referrerUid === input.inviteeUid) return { linked: false, reason: "self-referral", points: 0 };

  const invitee = await getReferralProfile(input.inviteeUid);
  if (invitee?.referredBy) return { linked: false, reason: "already-linked", points: 0 };

  const referrer = await getReferralProfile(referrerUid);
  if (!referrer || referrer.blocked) return { linked: false, reason: "ineligible", points: 0 };

  const now = new Date().toISOString();
  await adminSetDoc(`referralProfiles/${input.inviteeUid}`, { referredBy: referrerUid, updatedAt: now });
  await adminSetDoc(`users/${input.inviteeUid}`, { referredBy: referrerUid, updatedAt: new Date() });
  await adminSetDoc(`referralProfiles/${referrerUid}`, {
    referrals: referrer.referrals + 1,
    updatedAt: now,
  });

  await awardPoints({
    uid: referrerUid,
    points: config.joinPointsReferrer,
    reason: "referral-join",
    detail: input.inviteeEmail ?? input.inviteeUid,
    key: `join_ref_${input.inviteeUid}`,
  });
  const gotInvitee = await awardPoints({
    uid: input.inviteeUid,
    points: config.joinPointsInvitee,
    reason: "referral-welcome",
    detail: code,
    key: `join_inv_${input.inviteeUid}`,
  });

  await notify(referrerUid, "New referral joined", "Someone joined BQ Sqwad AI with your referral link.");
  await checkMilestone(referrerUid, config);

  return { linked: true, points: gotInvitee ? config.joinPointsInvitee : 0 };
}

/** Called from verified payment paths only (webhook / server verification). */
export async function recordSubscribedReferral(input: {
  inviteeUid: string;
  planId?: string;
  reference: string;
}): Promise<void> {
  const config = await getReferralConfig();
  if (!config.enabled) return;
  const invitee = await getReferralProfile(input.inviteeUid);
  if (!invitee?.referredBy) return;

  const referrerUid = invitee.referredBy;
  const referrer = await getReferralProfile(referrerUid);
  if (!referrer || referrer.blocked) return;

  // Idempotency: ensure we only count one subscription per referred user.
  // We use a deterministic key based on the invitee UID for the counter update event.
  const counterKey = `sub_count_${input.inviteeUid}`;
  const alreadyCounted = await adminGetDoc(`referralEvents/${counterKey}`).catch(() => null);

  const planPoints = input.planId ? config.subscriptionPointsByPlan[input.planId] : undefined;
  const referrerPoints = planPoints ?? config.subscriptionPointsReferrer;

  // Points are awarded per payment (renewals allowed), but counter increments only once.
  const first = await awardPoints({
    uid: referrerUid,
    points: referrerPoints,
    reason: "referral-subscription",
    detail: input.planId ?? "",
    key: `sub_ref_${input.reference}`,
  });
  
  await awardPoints({
    uid: input.inviteeUid,
    points: config.subscriptionPointsInvitee,
    reason: "subscription-bonus",
    detail: input.planId ?? "",
    key: `sub_inv_${input.reference}`,
  });

  if (!alreadyCounted) {
    // Increment the counter only for the very first subscription from this invitee.
    await adminSetDoc(`referralEvents/${counterKey}`, {
      uid: referrerUid,
      inviteeUid: input.inviteeUid,
      reason: "referral-subscription-first",
      createdAt: new Date().toISOString(),
    });

    await adminSetDoc(`referralProfiles/${referrerUid}`, {
      subscribedReferrals: (referrer.subscribedReferrals || 0) + 1,
      updatedAt: new Date().toISOString(),
    }, true);


    await notify(
      referrerUid,
      "Referral subscribed",
      `You earned ${referrerPoints} referral points from a new subscribed referral!`,
    );
    await checkMilestone(referrerUid, config);
  } else if (first) {
    // Still notify for renewals if points were awarded.
    await notify(
      referrerUid,
      "Referral renewal",
      `You earned ${referrerPoints} referral points from a referral renewal.`,
    );
  }
}

async function checkMilestone(uid: string, config: ReferralConfig): Promise<void> {
  const profile = await getReferralProfile(uid);
  if (!profile) return;
  const target = config.milestone.referrals;
  if (profile.subscribedReferrals < target) return;
  const step = Math.floor(profile.subscribedReferrals / target);
  const awarded = await awardPoints({
    uid,
    points: config.milestone.points,
    reason: "referral-milestone",
    detail: `${step * target} subscribed referrals`,
    key: `milestone_${uid}_${step}`,
  });
  if (!awarded) return;
  await notify(uid, "Milestone reached", `You reached ${step * target} subscribed referrals.`);
  if (config.milestone.rewardEnabled && config.milestone.rewardAmount > 0) {
    await issueReward({
      uid,
      type: config.milestone.rewardType,
      amount: config.milestone.rewardAmount,
      currency: config.milestone.rewardCurrency,
      reason: `Milestone: ${step * target} subscribed referrals`,
      source: "milestone",
      key: `milestone_reward_${uid}_${step}`,
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                 */
/* -------------------------------------------------------------------------- */

export type LeaderboardRow = {
  rank: number;
  uid: string;
  displayName: string;
  country: string;
  countryFlag: string;
  avatar: string;
  points: number;
  referrals: number;
  subscribedReferrals: number;
  level: string;
  previousRank: number;
  /** Internal marker — only ever exposed to administrators. */
  official?: boolean;
};

const FIELD: Record<PeriodType, keyof ReferralProfile> = {
  daily: "pointsDaily",
  weekly: "pointsWeekly",
  monthly: "pointsMonthly",
  allTime: "points",
};

async function allProfiles(limit = 1000): Promise<ReferralProfile[]> {
  const rows = await adminQuery({ from: [{ collectionId: "referralProfiles" }], limit });
  return rows.map((r) => mapProfile({ ...r, uid: r.uid ?? r.id }));
}

/**
 * Ranked leaderboard for one period. `forAdmin` keeps the official-account
 * marker; the public feed never carries it (labels are hidden by request).
 */
export async function listLeaderboard(input: {
  period: PeriodType;
  limit?: number;
  forAdmin?: boolean;
}): Promise<LeaderboardRow[]> {
  const config = await getReferralConfig();
  const limit = Math.min(config.leaderboardSize, input.limit ?? config.leaderboardSize);
  const today = { d: periodKey("daily"), w: periodKey("weekly"), m: periodKey("monthly") };
  const profiles = await allProfiles(2000);

  const value = (p: ReferralProfile): number => {
    // A stale bucket from a previous period counts as zero until it is rolled.
    if (input.period === "daily") return p.dailyKey === today.d ? p.pointsDaily : 0;
    if (input.period === "weekly") return p.weeklyKey === today.w ? p.pointsWeekly : 0;
    if (input.period === "monthly") return p.monthlyKey === today.m ? p.pointsMonthly : 0;
    return p[FIELD.allTime] as number;
  };

  return profiles
    .filter((p) => !p.blocked)
    .map((p) => ({ p, v: value(p) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v || b.p.subscribedReferrals - a.p.subscribedReferrals)
    .slice(0, limit)
    .map(({ p, v }, i) => {
      const lvl = levelFor(config.levels, p.points, p.subscribedReferrals);
      const row: LeaderboardRow = {
        rank: i + 1,
        uid: p.uid,
        displayName: p.displayName || "BQ member",
        country: config.showCountry ? p.country : "",
        countryFlag: config.showCountry ? p.countryFlag : "",
        avatar: p.avatar,
        points: v,
        referrals: p.referrals,
        subscribedReferrals: p.subscribedReferrals,
        level: lvl.level.name,
        previousRank: p.previousRank,
      };
      if (input.forAdmin) row.official = p.accountType === "OFFICIAL_AUTOMATED";
      return row;
    });
}

/* -------------------------------------------------------------------------- */
/* Tasks                                                                       */
/* -------------------------------------------------------------------------- */

function mapTask(r: Record<string, unknown>): ReferralTask {
  return {
    id: String(r.id ?? ""),
    name: String(r.name ?? ""),
    description: String(r.description ?? ""),
    points: Number(r.points) || 0,
    rewardType: (r.rewardType as ReferralTask["rewardType"]) ?? "none",
    rewardAmount: Number(r.rewardAmount) || 0,
    url: String(r.url ?? ""),
    startsAt: String(r.startsAt ?? ""),
    endsAt: String(r.endsAt ?? ""),
    maxCompletions: Number(r.maxCompletions) || 0,
    dailyLimit: Number(r.dailyLimit) || 0,
    minLevel: Number(r.minLevel) || 1,
    verification: (r.verification as ReferralTask["verification"]) ?? "self-declared",
    active: r.active !== false,
    createdAt: String(r.createdAt ?? ""),
    updatedAt: String(r.updatedAt ?? ""),
  };
}

export async function listTasks(onlyActive = false): Promise<ReferralTask[]> {
  const rows = await adminQuery({ from: [{ collectionId: "referralTasks" }], limit: 200 });
  const now = new Date().toISOString();
  return rows
    .map(mapTask)
    .filter((t) =>
      !onlyActive
        ? true
        : t.active && (!t.startsAt || t.startsAt <= now) && (!t.endsAt || t.endsAt >= now),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function upsertTask(
  input: Partial<ReferralTask>,
  actor: { uid: string; email: string | null },
): Promise<ReferralTask> {
  const id = input.id || newId();
  const now = new Date().toISOString();
  const existing = input.id ? await adminGetDoc(`referralTasks/${id}`).catch(() => null) : null;
  const task: ReferralTask = {
    ...mapTask({ ...(existing ?? {}), id }),
    ...input,
    id,
    name: String(input.name ?? existing?.name ?? "Untitled task").slice(0, 120),
    description: String(input.description ?? existing?.description ?? "").slice(0, 600),
    points: Math.max(0, Math.round(Number(input.points ?? existing?.points ?? 0))),
    createdAt: String(existing?.createdAt ?? now),
    updatedAt: now,
  };
  await adminSetDoc(`referralTasks/${id}`, task as unknown as Record<string, unknown>, false);
  await logAudit({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: "referral.task.save",
    target: `referralTasks/${id}`,
  });
  return task;
}

export async function deleteTask(
  id: string,
  actor: { uid: string; email: string | null },
): Promise<void> {
  await adminDeleteDoc(`referralTasks/${id}`);
  await logAudit({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: "referral.task.delete",
    target: `referralTasks/${id}`,
  });
}

export type TaskClaim = {
  id: string;
  uid: string;
  taskId: string;
  points: number;
  day: string;
  createdAt: string;
};

async function claimsFor(uid: string, taskId: string): Promise<TaskClaim[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "referralTaskClaims" }],
    where: {
      compositeFilter: {
        op: "AND",
        filters: [
          { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } },
          { fieldFilter: { field: { fieldPath: "taskId" }, op: "EQUAL", value: { stringValue: taskId } } },
        ],
      },
    },
    limit: 200,
  });
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    uid: String(r.uid ?? ""),
    taskId: String(r.taskId ?? ""),
    points: Number(r.points) || 0,
    day: String(r.day ?? ""),
    createdAt: String(r.createdAt ?? ""),
  }));
}

/** Complete a task. Limits, windows and level gates are enforced here. */
export async function completeTask(input: {
  uid: string;
  taskId: string;
}): Promise<{ ok: boolean; message: string; points: number }> {
  const config = await getReferralConfig();
  if (!config.enabled) return { ok: false, message: "The referral program is currently closed.", points: 0 };

  const doc = await adminGetDoc(`referralTasks/${input.taskId}`).catch(() => null);
  if (!doc) return { ok: false, message: "That task no longer exists.", points: 0 };
  const task = mapTask({ ...doc, id: input.taskId });
  // Only genuinely self-declared, points-only tasks may be completed directly.
  // Reward-bearing and externally verified tasks need a separate trusted
  // verification/approval flow; never mint credits or other rewards from a
  // client assertion.
  if (task.verification !== "self-declared") {
    return { ok: false, message: "This task requires verification before it can be completed.", points: 0 };
  }
  if (task.rewardType !== "none" && task.rewardAmount > 0) {
    return { ok: false, message: "This task reward requires administrator verification. No reward has been issued.", points: 0 };
  }
  const now = new Date().toISOString();
  if (!task.active) return { ok: false, message: "That task is not active.", points: 0 };
  if (task.startsAt && task.startsAt > now) return { ok: false, message: "That task has not started yet.", points: 0 };
  if (task.endsAt && task.endsAt < now) return { ok: false, message: "That task has ended.", points: 0 };

  const profile = await getReferralProfile(input.uid);
  if (!profile) return { ok: false, message: "Referral profile not found.", points: 0 };
  if (profile.blocked) return { ok: false, message: "This account cannot earn referral points.", points: 0 };

  const level = levelFor(config.levels, profile.points, profile.subscribedReferrals);
  if (level.index < task.minLevel) {
    return { ok: false, message: `This task unlocks at level ${task.minLevel}.`, points: 0 };
  }

  const claims = await claimsFor(input.uid, input.taskId);
  if (task.maxCompletions > 0 && claims.length >= task.maxCompletions) {
    return { ok: false, message: "You have already completed this task the maximum number of times.", points: 0 };
  }
  const day = periodKey("daily");
  if (task.dailyLimit > 0 && claims.filter((c) => c.day === day).length >= task.dailyLimit) {
    return { ok: false, message: "You have reached today's limit for this task.", points: 0 };
  }

  const n = claims.length + 1;
  const id = `${input.uid}_${input.taskId}_${n}`;
  await adminSetDoc(
    `referralTaskClaims/${id}`,
    { uid: input.uid, taskId: input.taskId, points: task.points, day, createdAt: now },
    false,
  );
  const awarded = await awardPoints({
    uid: input.uid,
    points: task.points,
    reason: "task",
    detail: task.name,
    key: `task_${id}`,
  });
  if (task.rewardType !== "none" && task.rewardAmount > 0) {
    await issueReward({
      uid: input.uid,
      type: task.rewardType,
      amount: task.rewardAmount,
      currency: "USD",
      reason: `Task reward — ${task.name}`,
      source: "task",
      key: `task_reward_${id}`,
    });
  }
  return {
    ok: true,
    message: awarded ? `Task completed — ${task.points} points added.` : "Task recorded.",
    points: task.points,
  };
}

export async function listMyClaims(uid: string): Promise<TaskClaim[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "referralTaskClaims" }],
    where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } },
    limit: 300,
  });
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    uid: String(r.uid ?? ""),
    taskId: String(r.taskId ?? ""),
    points: Number(r.points) || 0,
    day: String(r.day ?? ""),
    createdAt: String(r.createdAt ?? ""),
  }));
}

/* -------------------------------------------------------------------------- */
/* Rewards                                                                     */
/* -------------------------------------------------------------------------- */

export type ReferralReward = {
  id: string;
  uid: string;
  displayName: string;
  type: RewardType;
  amount: number;
  currency: string;
  reason: string;
  source: string;
  status: "issued" | "pending" | "paid" | "reversed";
  reference: string;
  adminEmail: string;
  createdAt: string;
  updatedAt: string;
};

const EARNED_FIELD: Record<RewardType, keyof ReferralProfile> = {
  credits: "earnedCredits",
  cash: "earnedCash",
  tokens: "earnedTokens",
  tickets: "earnedTickets",
  airtime: "earnedAirtime",
};

/**
 * Record — and where possible settle — one reward. Credits are the only type
 * that settles automatically (straight into the existing credit ledger); cash,
 * tokens, tickets and airtime are recorded as pending payouts for the admin.
 */
export async function issueReward(input: {
  uid: string;
  type: RewardType;
  amount: number;
  currency?: string;
  reason: string;
  source: string;
  key?: string;
  adminUid?: string;
  adminEmail?: string;
}): Promise<ReferralReward | null> {
  const config = await getReferralConfig();
  if (input.type === "tokens" && !config.tokensEnabled) return null;
  if (input.type === "tickets" && !config.ticketsEnabled) return null;
  if (input.type === "airtime" && !config.airtimeEnabled) return null;
  const amount = Math.max(0, Number(input.amount) || 0);
  if (amount <= 0) return null;

  const id = (input.key ?? `reward_${newId()}`).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 180);
  const existing = await adminGetDoc(`referralRewards/${id}`).catch(() => null);
  if (existing) return null;

  const profile = await getReferralProfile(input.uid);
  const now = new Date().toISOString();
  const reward: ReferralReward = {
    id,
    uid: input.uid,
    displayName: profile?.displayName ?? "",
    type: input.type,
    amount,
    currency: (input.currency ?? "USD").toUpperCase().slice(0, 3),
    reason: input.reason.slice(0, 300),
    source: input.source,
    status: input.type === "credits" ? "paid" : "pending",
    reference: "",
    adminEmail: input.adminEmail ?? "",
    createdAt: now,
    updatedAt: now,
  };
  await adminSetDoc(`referralRewards/${id}`, reward as unknown as Record<string, unknown>, false);

  if (input.type === "credits") {
    await grantCredits({
      uid: input.uid,
      credits: amount,
      feature: "referral-reward",
      reason: reward.reason,
      note: `Referral program reward (${input.source})`,
      reference: id,
      adminUid: input.adminUid,
      adminEmail: input.adminEmail,
    }).catch(async (error) => {
      await adminSetDoc(`referralRewards/${id}`, { status: "pending", updatedAt: new Date().toISOString() });
      console.error("referral credit reward failed", error);
    });
  }

  if (profile) {
    const field = EARNED_FIELD[input.type];
    await adminSetDoc(`referralProfiles/${input.uid}`, {
      [field]: (profile[field] as number) + amount,
      updatedAt: now,
    });
  }
  await notify(input.uid, "Referral reward issued", `${reward.reason} — ${amount} ${reward.type}.`);
  await logAudit({
    actorUid: input.adminUid ?? "system",
    actorEmail: input.adminEmail ?? null,
    action: "referral.reward.issue",
    target: `referralRewards/${id}`,
    amount,
    metadata: { uid: input.uid, type: input.type, source: input.source },
  });
  return reward;
}

export async function setRewardStatus(input: {
  id: string;
  status: ReferralReward["status"];
  reference?: string;
  actor: { uid: string; email: string | null };
}): Promise<void> {
  await adminSetDoc(`referralRewards/${input.id}`, {
    status: input.status,
    reference: input.reference ?? "",
    updatedAt: new Date().toISOString(),
    adminEmail: input.actor.email ?? "",
  });
  await logAudit({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    action: `referral.reward.${input.status}`,
    target: `referralRewards/${input.id}`,
  });
}

export async function listRewards(opts: { uid?: string; limit?: number } = {}): Promise<ReferralReward[]> {
  const query: Record<string, unknown> = {
    from: [{ collectionId: "referralRewards" }],
    limit: Math.min(500, opts.limit ?? 200),
  };
  if (opts.uid) {
    query.where = {
      fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: opts.uid } },
    };
  }
  const rows = await adminQuery(query);
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      uid: String(r.uid ?? ""),
      displayName: String(r.displayName ?? ""),
      type: (r.type as RewardType) ?? "credits",
      amount: Number(r.amount) || 0,
      currency: String(r.currency ?? "USD"),
      reason: String(r.reason ?? ""),
      source: String(r.source ?? ""),
      status: (r.status as ReferralReward["status"]) ?? "pending",
      reference: String(r.reference ?? ""),
      adminEmail: String(r.adminEmail ?? ""),
      createdAt: String(r.createdAt ?? ""),
      updatedAt: String(r.updatedAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* -------------------------------------------------------------------------- */
/* Notifications                                                               */
/* -------------------------------------------------------------------------- */

export type ReferralNotification = {
  id: string;
  uid: string;
  title: string;
  body: string;
  createdAt: string;
};

export async function notify(uid: string, title: string, body: string): Promise<void> {
  const id = `${Date.now()}_${newId()}`;
  await adminSetDoc(
    `referralNotifications/${id}`,
    { uid, title: title.slice(0, 120), body: body.slice(0, 400), createdAt: new Date().toISOString() },
    false,
  ).catch(() => undefined);
}

export async function listNotifications(uid: string, limit = 25): Promise<ReferralNotification[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "referralNotifications" }],
    where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } },
    limit,
  });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      uid: String(r.uid ?? ""),
      title: String(r.title ?? ""),
      body: String(r.body ?? ""),
      createdAt: String(r.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* -------------------------------------------------------------------------- */
/* Period finalisation                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Rank a finished period, issue the configured rewards to the winners, archive
 * the snapshot and reset that period's counters. Idempotent per period key.
 */
export async function finalisePeriod(input: {
  period: Exclude<PeriodType, "allTime">;
  key?: string;
  actor?: { uid: string; email: string | null };
}): Promise<{ finalised: boolean; winners: number; key: string }> {
  const config = await getReferralConfig();
  const conf = config[input.period];
  const key = input.key ?? periodKey(input.period);
  const archiveId = `${input.period}_${key}`;
  const existing = await adminGetDoc(`referralPeriods/${archiveId}`).catch(() => null);
  if (existing) return { finalised: false, winners: 0, key };
  if (!conf.enabled) return { finalised: false, winners: 0, key };

  const board = await listLeaderboard({ period: input.period, limit: Math.max(conf.winners, 100) });
  const winners = board.slice(0, conf.winners);

  for (const row of winners) {
    const slot = conf.slots.find((s) => s.rank === row.rank);
    if (!slot) continue;
    const level = levelFor(config.levels, row.points, row.subscribedReferrals);
    if (!level.level.eligibleRewards.includes(slot.type)) continue;
    const amount = Math.round(slot.amount * level.level.rewardMultiplier * 100) / 100;
    // eslint-disable-next-line no-await-in-loop
    await issueReward({
      uid: row.uid,
      type: slot.type,
      amount,
      currency: slot.currency,
      reason: `${input.period} leaderboard — rank ${row.rank} (${key})`,
      source: `${input.period}-leaderboard`,
      key: `period_${archiveId}_${row.uid}`,
      adminUid: input.actor?.uid,
      adminEmail: input.actor?.email ?? undefined,
    });
    if (config.notifyWinners) {
      // eslint-disable-next-line no-await-in-loop
      await notify(row.uid, "You placed on the leaderboard", `Rank ${row.rank} in the ${input.period} competition.`);
    }
  }

  await adminSetDoc(
    `referralPeriods/${archiveId}`,
    {
      period: input.period,
      key,
      winners: winners.length,
      rows: JSON.stringify(board.slice(0, 100)),
      finalisedAt: new Date().toISOString(),
      finalisedBy: input.actor?.email ?? "system",
    },
    false,
  );

  // Reset that period's counters and remember each user's rank for movement arrows.
  const profiles = await allProfiles();
  const rankByUid = new Map(board.map((r) => [r.uid, r.rank]));
  const field = input.period === "daily" ? "pointsDaily" : input.period === "weekly" ? "pointsWeekly" : "pointsMonthly";
  for (const p of profiles) {
    // eslint-disable-next-line no-await-in-loop
    await adminSetDoc(`referralProfiles/${p.uid}`, {
      [field]: 0,
      previousRank: rankByUid.get(p.uid) ?? 0,
      updatedAt: new Date().toISOString(),
    }).catch(() => undefined);
  }

  await logAudit({
    actorUid: input.actor?.uid ?? "system",
    actorEmail: input.actor?.email ?? null,
    action: `referral.period.finalise.${input.period}`,
    target: `referralPeriods/${archiveId}`,
    amount: winners.length,
  });
  return { finalised: true, winners: winners.length, key };
}

export async function listArchivedPeriods(limit = 50) {
  const rows = await adminQuery({ from: [{ collectionId: "referralPeriods" }], limit });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      period: String(r.period ?? ""),
      key: String(r.key ?? ""),
      winners: Number(r.winners) || 0,
      finalisedAt: String(r.finalisedAt ?? ""),
      finalisedBy: String(r.finalisedBy ?? ""),
    }))
    .sort((a, b) => b.finalisedAt.localeCompare(a.finalisedAt));
}

/* -------------------------------------------------------------------------- */
/* Admin operations                                                            */
/* -------------------------------------------------------------------------- */

export async function adjustPoints(input: {
  uid: string;
  points: number;
  reason: string;
  actor: { uid: string; email: string | null };
}): Promise<void> {
  await awardPoints({
    uid: input.uid,
    points: input.points,
    reason: "admin-adjustment",
    detail: input.reason,
    key: `adjust_${input.uid}_${Date.now()}_${newId()}`,
  });
  await notify(input.uid, "Referral points adjusted", input.reason);
  await logAudit({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    action: "referral.points.adjust",
    target: `referralProfiles/${input.uid}`,
    amount: input.points,
    metadata: { reason: input.reason },
  });
}

export async function setProfileBlocked(input: {
  uid: string;
  blocked: boolean;
  reason: string;
  actor: { uid: string; email: string | null };
}): Promise<void> {
  await adminSetDoc(`referralProfiles/${input.uid}`, {
    blocked: input.blocked,
    updatedAt: new Date().toISOString(),
  });
  await logAudit({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    action: input.blocked ? "referral.profile.block" : "referral.profile.unblock",
    target: `referralProfiles/${input.uid}`,
    metadata: { reason: input.reason },
  });
}

export async function searchReferralProfiles(query: string, limit = 25): Promise<ReferralProfile[]> {
  const q = query.trim().toLowerCase();
  const profiles = await allProfiles();
  if (!q) return profiles.slice(0, limit);
  return profiles
    .filter(
      (p) =>
        p.uid.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q) ||
        p.country.toLowerCase().includes(q),
    )
    .slice(0, limit);
}

/**
 * Create (or refresh) the five internal promotional accounts. They are stored
 * as `OFFICIAL_AUTOMATED`, are never real customers and — per current program
 * settings — carry no public label on the leaderboard.
 */
export async function seedOfficialAccounts(actor: {
  uid: string;
  email: string | null;
}): Promise<number> {
  const now = new Date().toISOString();
  let created = 0;
  for (const account of OFFICIAL_ACCOUNTS) {
    // eslint-disable-next-line no-await-in-loop
    const existing = await adminGetDoc(`referralProfiles/${account.uid}`).catch(() => null);
    const base: Record<string, unknown> = {
      uid: account.uid,
      code: account.code,
      displayName: account.name,
      country: account.country,
      countryFlag: account.countryFlag,
      avatar: account.avatar,
      accountType: "OFFICIAL_AUTOMATED",
      updatedAt: now,
    };
    if (!existing) {
      created += 1;
      // eslint-disable-next-line no-await-in-loop
      await adminSetDoc(
        `referralProfiles/${account.uid}`,
        { ...EMPTY, ...base, createdAt: now, dailyKey: periodKey("daily"), weeklyKey: periodKey("weekly"), monthlyKey: periodKey("monthly") },
        false,
      );
      // eslint-disable-next-line no-await-in-loop
      await adminSetDoc(`referralCodes/${account.code}`, { uid: account.uid, createdAt: now });
    } else {
      // eslint-disable-next-line no-await-in-loop
      await adminSetDoc(`referralProfiles/${account.uid}`, base);
    }
  }
  await logAudit({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: "referral.official.seed",
    target: "referralProfiles",
    amount: created,
  });
  return created;
}

export async function adminStats() {
  const [profiles, rewards] = await Promise.all([allProfiles(2000), listRewards({ limit: 500 })]);
  const real = profiles.filter((p) => p.accountType === "USER");
  return {
    participants: real.length,
    officialAccounts: profiles.length - real.length,
    totalReferrals: real.reduce((s: number, p: any) => s + p.referrals, 0),
    subscribedReferrals: real.reduce((s: number, p: any) => s + p.subscribedReferrals, 0),
    totalPoints: real.reduce((s: number, p: any) => s + p.points, 0),
    blocked: profiles.filter((p) => p.blocked).length,
    rewardsIssued: rewards.length,
    rewardsPending: rewards.filter((r) => r.status === "pending").length,
    cashOutstanding: rewards
      .filter((r: any) => r.type === "cash" && r.status !== "paid" && r.status !== "reversed")
      .reduce((s: number, r: any) => s + r.amount, 0),
  };
}
