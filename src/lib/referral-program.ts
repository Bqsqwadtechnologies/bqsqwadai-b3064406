/**
 * BQ SQWAD AI — Referral program (client-safe shared module).
 *
 * Types, defaults, level table, period helpers and the published terms. Every
 * value here is a *display default*: the authoritative configuration lives in
 * Firestore (`config/referralProgram`) and is normalised through
 * `normaliseReferralConfig` on the server before anything is charged, awarded
 * or ranked. The browser never decides points, ranks or rewards.
 */

export const REWARD_TYPES = ["credits", "cash", "tokens", "tickets", "airtime"] as const;
export type RewardType = (typeof REWARD_TYPES)[number];

export type ReferralLevel = {
  id: string;
  name: string;
  requiredPoints: number;
  requiredReferrals: number;
  rewardMultiplier: number;
  eligibleRewards: RewardType[];
  benefits: string;
};

export type PeriodRewardSlot = {
  /** 1-based rank this slot applies to. */
  rank: number;
  type: RewardType;
  amount: number;
  currency: string;
};

export type PeriodConfig = {
  enabled: boolean;
  /** How many ranked users are eligible for rewards in this period. */
  winners: number;
  slots: PeriodRewardSlot[];
};

export type ReferralConfig = {
  enabled: boolean;
  /** Points for the referrer / the invited user when a valid join happens. */
  joinPointsReferrer: number;
  joinPointsInvitee: number;
  /** Default points for a verified eligible subscription/credit purchase. */
  subscriptionPointsReferrer: number;
  subscriptionPointsInvitee: number;
  /** Per-plan overrides, keyed by BQ plan id (higher tiers can pay more). */
  subscriptionPointsByPlan: Record<string, number>;
  milestone: {
    referrals: number;
    points: number;
    /** Optional extra reward at the milestone — off unless an admin turns it on. */
    rewardEnabled: boolean;
    rewardType: RewardType;
    rewardAmount: number;
    rewardCurrency: string;
  };
  leaderboardSize: number;
  /** Master switch — tokens are only a real reward once an admin enables them. */
  tokensEnabled: boolean;
  ticketsEnabled: boolean;
  airtimeEnabled: boolean;
  /** Public labelling of the five official automated accounts. */
  showOfficialLabel: boolean;
  showCountry: boolean;
  notifyWinners: boolean;
  notifyLeaderboard: boolean;
  daily: PeriodConfig;
  weekly: PeriodConfig;
  monthly: PeriodConfig;
  levels: ReferralLevel[];
  /** Optional program window; empty means always open. */
  startsAt: string;
  endsAt: string;
  termsNote: string;
};

export const DEFAULT_LEVELS: ReferralLevel[] = [
  { id: "l1", name: "Level 1 — Starter", requiredPoints: 0, requiredReferrals: 0, rewardMultiplier: 1, eligibleRewards: ["credits"], benefits: "Referral code, link and leaderboard access." },
  { id: "l2", name: "Level 2 — Builder", requiredPoints: 100, requiredReferrals: 5, rewardMultiplier: 1.1, eligibleRewards: ["credits", "tickets"], benefits: "Daily competition eligibility." },
  { id: "l3", name: "Level 3 — Promoter", requiredPoints: 500, requiredReferrals: 20, rewardMultiplier: 1.25, eligibleRewards: ["credits", "tickets", "airtime"], benefits: "Weekly competition eligibility." },
  { id: "l4", name: "Level 4 — Partner", requiredPoints: 2000, requiredReferrals: 60, rewardMultiplier: 1.5, eligibleRewards: ["credits", "tickets", "airtime", "cash"], benefits: "Monthly cash reward eligibility." },
  { id: "l5", name: "Level 5 — Ambassador", requiredPoints: 5000, requiredReferrals: 100, rewardMultiplier: 2, eligibleRewards: ["credits", "tickets", "airtime", "cash", "tokens"], benefits: "Highest reward multiplier and priority payouts." },
];

export const DEFAULT_REFERRAL_CONFIG: ReferralConfig = {
  enabled: true,
  joinPointsReferrer: 5,
  joinPointsInvitee: 5,
  subscriptionPointsReferrer: 50,
  subscriptionPointsInvitee: 50,
  subscriptionPointsByPlan: {},
  milestone: {
    referrals: 100,
    points: 500,
    rewardEnabled: false,
    rewardType: "credits",
    rewardAmount: 0,
    rewardCurrency: "USD",
  },
  leaderboardSize: 500,
  tokensEnabled: false,
  ticketsEnabled: true,
  airtimeEnabled: true,
  showOfficialLabel: false,
  showCountry: true,
  notifyWinners: true,
  notifyLeaderboard: true,
  daily: {
    enabled: true,
    winners: 5,
    slots: [
      { rank: 1, type: "credits", amount: 250, currency: "USD" },
      { rank: 2, type: "credits", amount: 150, currency: "USD" },
      { rank: 3, type: "credits", amount: 100, currency: "USD" },
      { rank: 4, type: "airtime", amount: 5, currency: "USD" },
      { rank: 5, type: "airtime", amount: 5, currency: "USD" },
    ],
  },
  weekly: {
    enabled: true,
    winners: 10,
    slots: [
      { rank: 1, type: "cash", amount: 100, currency: "USD" },
      { rank: 2, type: "cash", amount: 50, currency: "USD" },
      { rank: 3, type: "credits", amount: 500, currency: "USD" },
    ],
  },
  monthly: {
    enabled: true,
    winners: 100,
    slots: [
      { rank: 1, type: "cash", amount: 1000, currency: "USD" },
      { rank: 2, type: "cash", amount: 500, currency: "USD" },
      { rank: 3, type: "cash", amount: 250, currency: "USD" },
    ],
  },
  levels: DEFAULT_LEVELS,
  startsAt: "",
  endsAt: "",
  termsNote: "",
};

/* -------------------------------------------------------------------------- */
/* Official automated accounts                                                 */
/* -------------------------------------------------------------------------- */

export type OfficialAccount = {
  uid: string;
  code: string;
  name: string;
  country: string;
  countryFlag: string;
  avatar: string;
};

/**
 * Exactly five internal promotional accounts. They are stored with
 * `accountType: "OFFICIAL_AUTOMATED"`, never as normal users, and never carry a
 * payment or customer claim. Public labelling is controlled by
 * `config.showOfficialLabel` (currently off by request).
 */
export const OFFICIAL_ACCOUNTS: OfficialAccount[] = [
  { uid: "official-bq-bangladesh", code: "BQ-OFCBD1", name: "Official BQ Sqwad Bangladesh", country: "Bangladesh", countryFlag: "🇧🇩", avatar: "/official/bq-bangladesh.svg" },
  { uid: "official-bq-usa", code: "BQ-OFCUS1", name: "Official BQ Sqwad USA", country: "United States", countryFlag: "🇺🇸", avatar: "/official/bq-usa.svg" },
  { uid: "official-bq-india", code: "BQ-OFCIN1", name: "Official BQ Sqwad India", country: "India", countryFlag: "🇮🇳", avatar: "/official/bq-india.svg" },
  { uid: "official-bq-nigeria", code: "BQ-OFCNG1", name: "Official BQ Sqwad Nigeria", country: "Nigeria", countryFlag: "🇳🇬", avatar: "/official/bq-nigeria.svg" },
  { uid: "official-bq-argentina", code: "BQ-OFCAR1", name: "Official BQ Sqwad Argentina", country: "Argentina", countryFlag: "🇦🇷", avatar: "/official/bq-argentina.svg" },
];

export const OFFICIAL_UIDS = OFFICIAL_ACCOUNTS.map((a) => a.uid);

/* -------------------------------------------------------------------------- */
/* Tasks                                                                       */
/* -------------------------------------------------------------------------- */

export const TASK_VERIFICATIONS = ["self-declared", "link-visit", "admin-review"] as const;
export type TaskVerification = (typeof TASK_VERIFICATIONS)[number];

export type ReferralTask = {
  id: string;
  name: string;
  description: string;
  points: number;
  rewardType: RewardType | "none";
  rewardAmount: number;
  url: string;
  startsAt: string;
  endsAt: string;
  /** Per-user lifetime completions (0 = unlimited). */
  maxCompletions: number;
  /** Per-user completions per calendar day (0 = unlimited). */
  dailyLimit: number;
  /** Minimum level index (1-based) required to see/complete the task. */
  minLevel: number;
  verification: TaskVerification;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

export const REFERRAL_LINK_BASE = "https://bqsqwadai.com/ref";

export function referralLink(code: string): string {
  return `${REFERRAL_LINK_BASE}/${code}`;
}

/** Normalise anything a user pastes into the canonical `BQ-XXXXXX` shape. */
export function normaliseCode(input: string): string {
  const raw = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = raw.startsWith("BQ") ? raw.slice(2) : raw;
  return `BQ-${body}`;
}

export type PeriodType = "daily" | "weekly" | "monthly" | "allTime";

export function periodKey(type: PeriodType, at: Date = new Date()): string {
  if (type === "allTime") return "all";
  const y = at.getUTCFullYear();
  if (type === "monthly") return `${y}-${String(at.getUTCMonth() + 1).padStart(2, "0")}`;
  if (type === "daily") {
    return `${y}-${String(at.getUTCMonth() + 1).padStart(2, "0")}-${String(at.getUTCDate()).padStart(2, "0")}`;
  }
  // ISO week
  const d = new Date(Date.UTC(y, at.getUTCMonth(), at.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function levelFor(
  levels: ReferralLevel[],
  points: number,
  referrals: number,
): { level: ReferralLevel; index: number; next: ReferralLevel | null } {
  const ordered = [...levels].sort((a, b) => a.requiredPoints - b.requiredPoints);
  let index = 0;
  ordered.forEach((l, i) => {
    if (points >= l.requiredPoints && referrals >= l.requiredReferrals) index = i;
  });
  return {
    level: ordered[index] ?? DEFAULT_LEVELS[0]!,
    index: index + 1,
    next: ordered[index + 1] ?? null,
  };
}

export const REFERRAL_TERMS: string[] = [
  "Each user receives a unique referral code and referral link.",
  "Referral points are awarded only for genuine eligible activities.",
  "Self-referrals are prohibited.",
  "Duplicate, fraudulent, automated or manipulated referrals may be rejected.",
  "A subscribed referral must complete a verified eligible purchase or subscription before subscription-based points are awarded.",
  "Failed, cancelled, reversed or fraudulent transactions do not qualify.",
  "Referral rewards may be issued as credits, tokens, cash, tickets, airtime or other eligible rewards depending on the user's level, points, rank and current reward configuration.",
  "Daily, weekly and monthly competitions operate according to the currently published reward rules.",
  "Monthly points reset at the beginning of each new monthly competition period, while historical rewards and previous leaderboard results remain recorded.",
  "Rewards may be subject to verification before payment or issuance.",
  "BQ Sqwad may reverse rewards obtained through fraudulent or invalid activity.",
  "The Super Admin may modify referral rules, task values, reward values, eligibility requirements and competition periods where appropriate. Changes are reflected in the published referral-program rules.",
  "Cash rewards are paid only when approved and recorded through the official reward and payment system.",
  "Users must provide accurate account information for eligible rewards.",
  "BQ Sqwad does not guarantee a specific amount of income from the referral program.",
  "Participation does not guarantee leaderboard placement.",
  "Leaderboard rankings are determined by eligible points and published rules.",
  "Official automated BQ Sqwad accounts are promotional or system accounts and must not be represented as independent real customers.",
  "BQ Sqwad reserves the right to investigate suspicious referral activity.",
  "The referral program is subject to applicable laws and regulations.",
  "By participating in the referral program, users agree to these terms and conditions.",
];

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function slots(v: unknown, fallback: PeriodRewardSlot[]): PeriodRewardSlot[] {
  if (!Array.isArray(v)) return fallback;
  return v
    .map((s) => {
      const r = (s ?? {}) as Record<string, unknown>;
      const type = REWARD_TYPES.includes(r.type as RewardType) ? (r.type as RewardType) : "credits";
      return {
        rank: Math.max(1, Math.round(num(r.rank, 1))),
        type,
        amount: Math.max(0, num(r.amount, 0)),
        currency: String(r.currency ?? "USD").toUpperCase().slice(0, 3),
      };
    })
    .sort((a, b) => a.rank - b.rank);
}

function period(v: unknown, fallback: PeriodConfig): PeriodConfig {
  const r = (v ?? {}) as Record<string, unknown>;
  return {
    enabled: r.enabled === undefined ? fallback.enabled : r.enabled === true,
    winners: Math.max(0, Math.round(num(r.winners, fallback.winners))),
    slots: slots(r.slots, fallback.slots),
  };
}

/** Authoritative shape guard — every read and write goes through this. */
export function normaliseReferralConfig(input: unknown): ReferralConfig {
  const r = (input ?? {}) as Record<string, unknown>;
  const d = DEFAULT_REFERRAL_CONFIG;
  const milestone = (r.milestone ?? {}) as Record<string, unknown>;
  const rawLevels = Array.isArray(r.levels) && r.levels.length > 0 ? r.levels : d.levels;
  return {
    enabled: r.enabled === undefined ? d.enabled : r.enabled === true,
    joinPointsReferrer: Math.max(0, Math.round(num(r.joinPointsReferrer, d.joinPointsReferrer))),
    joinPointsInvitee: Math.max(0, Math.round(num(r.joinPointsInvitee, d.joinPointsInvitee))),
    subscriptionPointsReferrer: Math.max(0, Math.round(num(r.subscriptionPointsReferrer, d.subscriptionPointsReferrer))),
    subscriptionPointsInvitee: Math.max(0, Math.round(num(r.subscriptionPointsInvitee, d.subscriptionPointsInvitee))),
    subscriptionPointsByPlan: Object.fromEntries(
      Object.entries((r.subscriptionPointsByPlan ?? {}) as Record<string, unknown>).map(([k, v]) => [
        k,
        Math.max(0, Math.round(num(v, 0))),
      ]),
    ),
    milestone: {
      referrals: Math.max(1, Math.round(num(milestone.referrals, d.milestone.referrals))),
      points: Math.max(0, Math.round(num(milestone.points, d.milestone.points))),
      rewardEnabled: milestone.rewardEnabled === true,
      rewardType: REWARD_TYPES.includes(milestone.rewardType as RewardType)
        ? (milestone.rewardType as RewardType)
        : d.milestone.rewardType,
      rewardAmount: Math.max(0, num(milestone.rewardAmount, 0)),
      rewardCurrency: String(milestone.rewardCurrency ?? "USD").toUpperCase().slice(0, 3),
    },
    leaderboardSize: Math.min(500, Math.max(10, Math.round(num(r.leaderboardSize, d.leaderboardSize)))),
    tokensEnabled: r.tokensEnabled === true,
    ticketsEnabled: r.ticketsEnabled === undefined ? d.ticketsEnabled : r.ticketsEnabled === true,
    airtimeEnabled: r.airtimeEnabled === undefined ? d.airtimeEnabled : r.airtimeEnabled === true,
    showOfficialLabel: r.showOfficialLabel === true,
    showCountry: r.showCountry === undefined ? d.showCountry : r.showCountry === true,
    notifyWinners: r.notifyWinners === undefined ? d.notifyWinners : r.notifyWinners === true,
    notifyLeaderboard: r.notifyLeaderboard === undefined ? d.notifyLeaderboard : r.notifyLeaderboard === true,
    daily: period(r.daily, d.daily),
    weekly: period(r.weekly, d.weekly),
    monthly: period(r.monthly, d.monthly),
    levels: (rawLevels as unknown[]).map((l, i) => {
      const x = (l ?? {}) as Record<string, unknown>;
      const fb = d.levels[Math.min(i, d.levels.length - 1)]!;
      return {
        id: String(x.id ?? fb.id),
        name: String(x.name ?? fb.name).slice(0, 80),
        requiredPoints: Math.max(0, Math.round(num(x.requiredPoints, fb.requiredPoints))),
        requiredReferrals: Math.max(0, Math.round(num(x.requiredReferrals, fb.requiredReferrals))),
        rewardMultiplier: Math.min(10, Math.max(0, num(x.rewardMultiplier, fb.rewardMultiplier))),
        eligibleRewards: Array.isArray(x.eligibleRewards)
          ? (x.eligibleRewards as unknown[]).filter((t): t is RewardType => REWARD_TYPES.includes(t as RewardType))
          : fb.eligibleRewards,
        benefits: String(x.benefits ?? fb.benefits).slice(0, 300),
      };
    }),
    startsAt: String(r.startsAt ?? ""),
    endsAt: String(r.endsAt ?? ""),
    termsNote: String(r.termsNote ?? "").slice(0, 2000),
  };
}
