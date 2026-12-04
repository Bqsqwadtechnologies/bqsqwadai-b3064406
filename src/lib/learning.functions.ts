/**
 * BQ Sqwad Learning — server functions.
 *
 * Every entry point verifies the caller's Firebase ID token on the server and
 * re-checks ownership of the learner profile before any lesson, progress or
 * certificate is touched. Nothing is trusted from client state.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const optionalToken = z.object({ idToken: z.string().min(20).optional() });
const tokenOnly = z.object({ idToken: z.string().min(20) });

const learnerInput = z.object({
  idToken: z.string().min(20),
  id: z.string().trim().min(1).max(128).optional(),
  displayName: z.string().trim().min(1).max(60),
  age: z.number().int().min(4).max(99),
  curriculumId: z.string().trim().min(1).max(40),
  level: z.string().trim().max(60).default(""),
  subjects: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  goal: z.string().trim().max(400).default(""),
  guardianName: z.string().trim().max(80).optional(),
  guardianEmail: z.string().trim().email().max(160).optional(),
  consentGranted: z.boolean().optional(),
});

const lessonInput = z.object({
  idToken: z.string().min(20),
  learnerId: z.string().trim().min(1).max(128),
  subjectId: z.string().trim().min(1).max(40),
  topic: z.string().trim().min(2).max(200),
  minutes: z.union([z.literal(5), z.literal(10), z.literal(20)]).default(10),
  useAdvancedModel: z.boolean().optional(),
  difficulty: z.string().max(60).optional(),
  explanationStyle: z.enum(["quick", "detailed"]).optional(),
  mode: z.string().optional(),
});

const completeInput = z.object({
  idToken: z.string().min(20),
  learnerId: z.string().trim().min(1).max(128),
  lessonId: z.string().trim().min(1).max(128),
  subjectId: z.string().trim().min(1).max(40),
  minutes: z.number().int().min(1).max(120),
  // Answers are checked against the answer key stored with the owned lesson.
  // -1 represents an unanswered question and is rejected by the server.
  answers: z.array(z.number().int().min(-1).max(20)).max(20),
});

/** Catalogue + the caller's own learners, entitlement and progress. */
export const getLearningHome = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => optionalToken.parse(data ?? {}))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const { CURRICULA, SUBJECTS, LESSON_LENGTHS, BADGES } = await import("./learning-catalog");
    const country = await guard.callerCountry();
    const [plans, premiumTiers, exams, capabilities] = await Promise.all([
      guard.pricedPlans(country),
      guard.pricedPremiumTiers(country),
      guard.pricedExams(country),
      guard.pricedCapabilities(),
    ]);
    const catalogue = {
      plans,
      premiumTiers,
      exams,
      capabilities,
      curricula: CURRICULA,
      subjects: SUBJECTS,
      lessonLengths: [...LESSON_LENGTHS],
      badges: BADGES,
      country,
    };
    type ProgressMap = Record<string, import("./learning.server").Progress>;
    if (!data.idToken) {
      return {
        ...catalogue,
        entitlement: null,
        premiumTierId: "standard" as const,
        learners: [] as import("./learning.server").Learner[],
        progress: {} as ProgressMap,
        lessonsToday: 0,
      };
    }

    let user;
    try {
      user = await guard.requireUser(data.idToken);
    } catch {
      return {
        ...catalogue,
        entitlement: null,
        premiumTierId: "standard" as const,
        learners: [] as import("./learning.server").Learner[],
        progress: {} as ProgressMap,
        lessonsToday: 0,
      };
    }
    const learning = await import("./learning.server");
    const [entitlement, premiumTierId, learners, lessonsToday] = await Promise.all([
      learning.getEntitlement(user.uid, user.isAdmin).catch((error) => {
        console.error("getLearningHome: entitlement failed");
        return null;
      }),
      learning.getPremiumTierId(user.uid),
      learning.listLearners(user.uid),
      learning.lessonsToday(user.uid),
    ]);
    const progressList = await Promise.all(learners.map((l) => learning.getProgress(l.id)));
    const progress: ProgressMap = {};
    progressList.forEach((p) => {
      progress[p.learnerId] = p;
    });
    return { ...catalogue, entitlement, premiumTierId, learners, progress, lessonsToday };
  });

/** Create or update a learner profile (encrypted name, COPPA consent gate). */
export const saveLearnerProfile = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => learnerInput.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    const entitlement = await learning.getEntitlement(user.uid, user.isAdmin);
    if (!data.id) {
      const existing = await learning.listLearners(user.uid);
      if (existing.length >= entitlement.seats) {
        throw new Error(
          `Your account can hold ${entitlement.seats} learner profile${entitlement.seats === 1 ? "" : "s"}. Remove one to add another.`,
        );
      }
    }
    return learning.saveLearner({
      ownerUid: user.uid,
      ownerEmail: user.email ?? "",
      ...(data.id ? { id: data.id } : {}),
      displayName: data.displayName,
      age: data.age,
      curriculumId: data.curriculumId,
      level: data.level,
      subjects: data.subjects,
      goal: data.goal,
      ...(data.guardianName ? { guardianName: data.guardianName } : {}),
      ...(data.guardianEmail ? { guardianEmail: data.guardianEmail } : {}),
      ...(data.consentGranted === undefined ? {} : { consentGranted: data.consentGranted }),
    });
  });

/** Guardians can withdraw consent at any time; lessons stop immediately. */
export const withdrawLearnerConsent = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), learnerId: z.string().trim().min(1).max(128) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    await learning.withdrawConsent(data.learnerId, user.uid);
    return { ok: true };
  });

/** Full erasure of a learner and everything attached to them. */
export const deleteLearnerProfile = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), learnerId: z.string().trim().min(1).max(128) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    await learning.deleteLearner(data.learnerId, user.uid);
    return { ok: true };
  });

/**
 * Generate one AI lesson. Learning no longer needs a subscription: each month
 * includes a free token allowance, then lessons are billed from the shared
 * credit balance by measured token usage. Safety mode, consent, subject scope
 * and progress tracking are always enforced server-side.
 */
export const createLesson = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => lessonInput.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    const [learner, entitlement] = await Promise.all([
      learning.requireOwnedLearner(data.learnerId, user.uid),
      learning.getEntitlement(user.uid, user.isAdmin),
    ]);
    // Subject-lock: block questions outside the learner's enrolled scope.
    // Server-side, not prompt-only — the request never reaches the AI.
    if (!learning.isTopicInScope(learner, data.subjectId)) {
      throw new Error(learning.OFF_TOPIC_MESSAGE);
    }
    // Existing Learning subscribers keep what they paid for until it ends.
    const legacyCovered = user.isAdmin || entitlement.planId !== "explorer";
    if (!legacyCovered) {
      const { hasRemainingFreeMonthlyQuota } = await import("./monthly-quota.server");
      const freeLeft = await hasRemainingFreeMonthlyQuota(user.uid, "learning").catch(() => false);
      if (!freeLeft) {
        const { getBalance } = await import("./credits.server");
        const balance = await getBalance(user.uid);
        if (!(balance.total > 0)) {
          throw new Error(
            "out_of_credits: You've used this month's free Learning allowance. Top up credits to keep learning.",
          );
        }
      }
    }
    return learning.generateLesson({
      learner,
      ownerUid: user.uid,
      subjectId: data.subjectId,
      topic: data.topic,
      minutes: data.minutes,
      difficulty: data.difficulty,
      explanationStyle: data.explanationStyle,
      mode: data.mode,
      billing: legacyCovered ? "covered" : "metered",
    });
  });

export const getLearnerLessons = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), learnerId: z.string().trim().min(1).max(128) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    await learning.requireOwnedLearner(data.learnerId, user.uid);
    const [lessons, progress, certificates] = await Promise.all([
      learning.listLessons(data.learnerId, 30),
      learning.getProgress(data.learnerId),
      learning.listCertificates(data.learnerId),
    ]);
    return { lessons, progress, certificates };
    // Individual list helpers already catch and degrade to empty results, so
    // this handler never throws once ownership is confirmed.
  });

/** Mark a lesson done, update streaks/badges and issue certificates. */
export const finishLesson = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => completeInput.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    const learner = await learning.requireOwnedLearner(data.learnerId, user.uid);
    return learning.completeLesson({
      learner,
      lessonId: data.lessonId,
      subjectId: data.subjectId,
      minutes: data.minutes,
      answers: data.answers,
    });
  });

/** Public certificate check — returns only what a verification page shows. */
export const checkCertificate = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ code: z.string().trim().min(6).max(40) }).parse(data),
  )
  .handler(async ({ data }) => {
    const learning = await import("./learning.server");
    return learning.verifyCertificate(data.code);
  });

/**
 * Switch the caller's learning plan. Paid plans are only activated here for the
 * administrator (test access); everyone else is routed through payments.
 */
export const activateLearningPlanFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        planId: z.enum(["explorer", "scholar", "academy", "school"]),
        period: z.enum(["monthly", "termly", "yearly"]).default("monthly"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    if (data.planId !== "explorer" && !user.isAdmin) {
      throw new Error("Checkout for this plan opens from the Pricing page.");
    }
    if (data.planId === "explorer") {
      await learning.cancelLearningPlan(user.uid);
      return learning.getEntitlement(user.uid, user.isAdmin);
    }
    await learning.activateLearningPlan({
      uid: user.uid,
      planId: data.planId,
      period: data.period,
    });
    return learning.getEntitlement(user.uid, user.isAdmin);
  });

/** Server-computed prorated cost of switching plan and/or premium tier. */
export const quoteLearningUpgrade = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        targetPlanId: z.enum(["explorer", "scholar", "academy", "school"]),
        targetPremiumTierId: z.enum(["standard", "plus", "premium", "elite"]),
        period: z.enum(["monthly", "termly", "yearly"]).default("monthly"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    const country = await guard.callerCountry();
    return learning.quoteLearningChange({
      uid: user.uid,
      targetPlanId: data.targetPlanId,
      targetPremiumTierId: data.targetPremiumTierId,
      period: data.period,
      country,
    });
  });

/**
 * Purchases a premium add-on tier / plan upgrade. Charges the caller's saved
 * card for the exact amount locked into the server-issued quote. The client
 * cannot influence the price: it may only reference a `quoteId` this server
 * produced. The amount is recomputed at charge time and any drift beyond one
 * cent aborts the transaction as a pricing mismatch. Downgrades are never
 * charged — they are scheduled for the next billing period.
 */
export const purchaseLearningUpgrade = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        targetPlanId: z.enum(["explorer", "scholar", "academy", "school"]),
        targetPremiumTierId: z.enum(["standard", "plus", "premium", "elite"]),
        period: z.enum(["monthly", "termly", "yearly"]).default("monthly"),
        quoteId: z.string().trim().min(6).max(128),
        idempotencyKey: z.string().trim().min(8).max(128),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    const country = await guard.callerCountry();
    const locked = await learning.loadUpgradeQuote(user.uid, data.quoteId);
    if (!locked) {
      throw new Error("This upgrade price has expired. Please review the new price and try again.");
    }
    const before = await learning.getLearningSubscription(user.uid);
    const quote = await learning.quoteLearningChange({
      uid: user.uid,
      targetPlanId: data.targetPlanId,
      targetPremiumTierId: data.targetPremiumTierId,
      period: data.period,
      country,
      persist: false,
    });

    // The checkout amount must equal the quoted amount, to the cent.
    if (
      locked.targetPlanId !== data.targetPlanId ||
      locked.targetPremiumTierId !== data.targetPremiumTierId ||
      locked.period !== data.period ||
      Math.abs(locked.amountDue - quote.amountDue) > 0.01
    ) {
      await learning.recordUpgradeAudit({
        uid: user.uid,
        quoteId: data.quoteId,
        fromPlanId: before.planId,
        fromTierId: String(before.premiumTier),
        fromPeriod: before.period,
        toPlanId: data.targetPlanId,
        toTierId: data.targetPremiumTierId,
        toPeriod: data.period,
        amountUsd: quote.amountDue,
        chargedAmount: 0,
        chargedCurrency: "USD",
        creditApplied: quote.creditApplied,
        remainingDays: quote.remainingDays,
        outcome: "mismatch_blocked",
        note: `quoted ${locked.amountDue} vs recomputed ${quote.amountDue}`,
      });
      throw new Error(
        "Pricing mismatch detected — the payment was stopped. Please refresh and review the upgrade price.",
      );
    }

    // Downgrades are never charged; they start at the next billing period.
    if (quote.isDowngrade || quote.effectiveAt === "next_period") {
      await learning.scheduleLearningChange({
        uid: user.uid,
        planId: data.targetPlanId,
        premiumTierId: data.targetPremiumTierId,
        period: data.period,
      });
      await learning.recordUpgradeAudit({
        uid: user.uid,
        quoteId: data.quoteId,
        fromPlanId: before.planId,
        fromTierId: String(before.premiumTier),
        fromPeriod: before.period,
        toPlanId: data.targetPlanId,
        toTierId: data.targetPremiumTierId,
        toPeriod: data.period,
        amountUsd: 0,
        chargedAmount: 0,
        chargedCurrency: "USD",
        creditApplied: quote.creditApplied,
        remainingDays: quote.remainingDays,
        outcome: "scheduled",
      });
      return { charged: false, scheduled: true as const, requiresCheckout: false as const, quote, subscription: null };
    }

    if (quote.amountDue <= 0) {
      const sub = await learning.applyLearningChange({
        uid: user.uid,
        planId: data.targetPlanId,
        premiumTierId: data.targetPremiumTierId,
        period: data.period,
      });
      await learning.recordUpgradeAudit({
        uid: user.uid,
        quoteId: data.quoteId,
        fromPlanId: before.planId,
        fromTierId: String(before.premiumTier),
        fromPeriod: before.period,
        toPlanId: data.targetPlanId,
        toTierId: data.targetPremiumTierId,
        toPeriod: data.period,
        amountUsd: 0,
        chargedAmount: 0,
        chargedCurrency: "USD",
        creditApplied: quote.creditApplied,
        remainingDays: quote.remainingDays,
        outcome: "no_charge",
      });
      return {
        charged: false,
        scheduled: false as const,
        requiresCheckout: false as const,
        quote,
        subscription: sub,
      };
    }

    const billing = await import("./billing.server");
    const pm = await billing.getPaymentMethod(user.uid);
    if (!pm?.authorizationCode) {
      await learning.recordUpgradeAudit({
        uid: user.uid,
        quoteId: data.quoteId,
        fromPlanId: before.planId,
        fromTierId: String(before.premiumTier),
        fromPeriod: before.period,
        toPlanId: data.targetPlanId,
        toTierId: data.targetPremiumTierId,
        toPeriod: data.period,
        amountUsd: quote.amountDue,
        chargedAmount: 0,
        chargedCurrency: "USD",
        creditApplied: quote.creditApplied,
        remainingDays: quote.remainingDays,
        outcome: "checkout_required",
      });
      return {
        charged: false,
        scheduled: false as const,
        requiresCheckout: true as const,
        quote,
        subscription: null,
      };
    }

    const idGuard = await import("./guard.server");
    const claimed = await idGuard.claimOnce(
      "learning-upgrade",
      `${user.uid}:${data.idempotencyKey}`,
    );
    if (!claimed) {
      // Already processed (or in flight) for this exact attempt — never
      // double-charge. Report the current state instead.
      const entitlement = await learning.getEntitlement(user.uid, user.isAdmin);
      return {
        charged: true,
        scheduled: false as const,
        requiresCheckout: false as const,
        quote,
        entitlement,
      };
    }

    const paystack = await import("./paystack.server");
    const { currencyForCountry } = await import("./currency");
    // Convert the EXACT calculated upgrade amount (never the full plan price)
    // using the same central conversion used for credit purchases.
    const settlement = paystack.settlementAmount(
      quote.amountDue,
      "USD",
      currencyForCountry(country),
    );
    const reference = `learning-upg-${user.uid}-${data.idempotencyKey}`;
    const result = await paystack.chargeAuthorization({
      email: pm.email || user.email || "",
      amount: settlement.amount,
      currency: settlement.currency,
      authorizationCode: pm.authorizationCode,
      reference,
      metadata: {
        uid: user.uid,
        module: "education",
        planId: data.targetPlanId,
        premiumTier: data.targetPremiumTierId,
        quoteId: data.quoteId,
        upgradeAmountUsd: quote.amountDue,
      },
    });
    if (result.status !== "success") {
      throw new Error("Your card was declined for this upgrade. Please update your payment method.");
    }

    const sub = await learning.applyLearningChange({
      uid: user.uid,
      planId: data.targetPlanId,
      premiumTierId: data.targetPremiumTierId,
      period: data.period,
      reference,
    });
    await billing.recordReceipt({
      uid: user.uid,
      email: pm.email,
      module: "education",
      planName: `${data.targetPlanId} (${data.targetPremiumTierId})`,
      cycle: data.period,
      amount: settlement.amount,
      currency: settlement.currency,
      reference,
      kind: "subscription",
      status: "paid",
    });
    await learning.recordUpgradeAudit({
      uid: user.uid,
      quoteId: data.quoteId,
      fromPlanId: before.planId,
      fromTierId: String(before.premiumTier),
      fromPeriod: before.period,
      toPlanId: data.targetPlanId,
      toTierId: data.targetPremiumTierId,
      toPeriod: data.period,
      amountUsd: quote.amountDue,
      chargedAmount: settlement.amount,
      chargedCurrency: settlement.currency,
      creditApplied: quote.creditApplied,
      remainingDays: quote.remainingDays,
      outcome: "charged",
      reference,
    });
    return {
      charged: true,
      scheduled: false as const,
      requiresCheckout: false as const,
      quote,
      subscription: sub,
    };
  });

/** Current admin identity summary, used to render the admin tabs. */
export const getMyAdminAccess = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const ip = await guard.callerIp();
    const identity = await access.resolveAdmin(data.idToken, ip);
    return {
      uid: identity.uid,
      email: identity.email,
      role: identity.role,
      permissions: identity.permissions,
      isOwner: identity.isOwner,
      mfa: identity.mfa,
      sessionAgeMinutes: identity.sessionAgeMinutes,
      reviewDueInDays: identity.reviewDueInDays,
    };
  });


/** School & Tutor: list classrooms owned by the authenticated school account. */
export const getSchoolClasses = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    return learning.listSchoolClasses(user.uid, user.isAdmin);
  });

/** School & Tutor: create a classroom after validating learner ownership and seats. */
export const createSchoolClass = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    idToken: z.string().min(20),
    name: z.string().trim().min(2).max(100),
    subject: z.string().trim().min(1).max(80),
    level: z.string().trim().max(60).default(""),
    curriculumId: z.string().trim().min(1).max(40),
    learnerIds: z.array(z.string().trim().min(1).max(128)).max(60).default([]),
  }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    return learning.createSchoolClass({ ...data, ownerUid: user.uid, isAdmin: user.isAdmin });
  });

/** School & Tutor: list assignments for the authenticated school account. */
export const getSchoolAssignments = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    return learning.listSchoolAssignments(user.uid, user.isAdmin);
  });

/** School & Tutor: save a draft or publish an assignment to an owned classroom. */
export const createSchoolAssignment = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    idToken: z.string().min(20),
    classId: z.string().trim().min(1).max(128),
    title: z.string().trim().min(2).max(120),
    instructions: z.string().trim().max(3000).default(""),
    dueAt: z.string().max(40).default(""),
    publish: z.boolean().default(false),
  }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    return learning.createSchoolAssignment({ ...data, ownerUid: user.uid, isAdmin: user.isAdmin });
  });


/** School & Tutor aggregate coverage report; no learner-identifying details. */
export const getSchoolCoverageReport = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    return learning.getSchoolCoverageReport(user.uid, user.isAdmin);
  });

/** Record a safeguarding follow-up against a learner owned by this account. */
export const createSchoolSafeguardingEntry = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    idToken: z.string().min(20),
    learnerId: z.string().trim().min(1).max(128),
    category: z.enum(["wellbeing", "safety_concern", "consent", "follow_up"]),
    summary: z.string().trim().min(3).max(1000),
    actionTaken: z.string().trim().max(1000).default(""),
  }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    return learning.createSchoolSafeguardingEntry({ ...data, ownerUid: user.uid, isAdmin: user.isAdmin });
  });

export const getSchoolSafeguardingEntries = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    return learning.listSchoolSafeguarding(user.uid, user.isAdmin);
  });


/** School & Tutor data-protection summary; aggregate metadata only. */
export const getSchoolDataProtectionReport = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const learning = await import("./learning.server");
    return learning.getSchoolDataProtectionReport(user.uid, user.isAdmin);
  });
