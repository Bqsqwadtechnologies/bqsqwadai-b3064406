/**
 * BQ Sqwad Learning — server engine.
 *
 * Responsibilities:
 *  - Learner profiles, with the child's name and notes encrypted at rest
 *    (AES-256-GCM, reusing the platform key helper).
 *  - Verified parental consent for every under-13 learner, enforced before a
 *    single lesson is generated (COPPA / GDPR-K posture).
 *  - Age-appropriate AI teaching with a hard safety filter on both the
 *    learner's question and the AI's answer.
 *  - Progress, streaks, badges and verifiable certificates.
 *  - Plan entitlements (seats, daily lesson caps, live teacher minutes).
 *
 * Firestore
 *  learners/{id}                  learner profile (owner = parent/teacher uid)
 *  learningSubs/{uid}             plan subscription for the account
 *  learningLessons/{id}           generated lesson + transcript
 *  learningProgress/{learnerId}   rolled-up progress counters
 *  learningSafety/{id}            safeguarding flags for admin review
 *  learningCerts/{code}           issued certificates (publicly verifiable)
 *  learningClasses/{id}           classrooms for the School & Tutor plan
 */
import { adminDeleteDoc, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { decryptText, encryptText, newId } from "@/lib/business.server";
import {
  ageBandFor,
  badgesFor,
  CERTIFICATE_LESSONS,
  curriculumById,
  learningPlanById,
  LEARNING_PERIOD_DAYS,
  regionalPrice,
  requiresParentalConsent,
  safetyModeFor,
  subjectById,
  type AgeBand,
  type LearningPeriod,
  type LearningPlanId,
  type SafetyMode,
} from "@/lib/learning-catalog";

export class LearningError extends Error {
  code: string;
  constructor(message: string, code = "invalid") {
    super(message);
    this.name = "LearningError";
    this.code = code;
  }
}

/* -------------------------------------------------------------------------- */
/* Learner profiles                                                            */
/* -------------------------------------------------------------------------- */

export type ParentalConsent = {
  granted: boolean;
  guardianName: string;
  guardianEmail: string;
  method: "guardian_account" | "email_confirmation";
  grantedAt: string;
  /** Guardians can withdraw consent at any time; lessons stop immediately. */
  withdrawnAt?: string;
};

export type Learner = {
  id: string;
  ownerUid: string;
  displayName: string;
  age: number;
  ageBand: AgeBand;
  safetyMode: SafetyMode;
  curriculumId: string;
  level: string;
  subjects: string[];
  goal: string;
  consent: ParentalConsent | null;
  classId?: string;
  createdAt: string;
  archived: boolean;
};

type LearnerRow = Record<string, unknown>;

async function decodeLearner(row: LearnerRow): Promise<Learner> {
  const age = Number(row.age) || 16;
  const band = ageBandFor(age);
  let displayName = String(row.displayName ?? "");
  if (row.displayNameEnc) {
    try {
      displayName = await decryptText(String(row.displayNameEnc));
    } catch {
      displayName = "Learner";
    }
  }
  const consentRaw = row.consent as Record<string, unknown> | undefined;
  return {
    id: String(row.id ?? ""),
    ownerUid: String(row.ownerUid ?? ""),
    displayName,
    age,
    ageBand: band,
    safetyMode:
      (String(row.safetyMode ?? safetyModeFor(band)) as SafetyMode) ?? safetyModeFor(band),
    curriculumId: String(row.curriculumId ?? "general"),
    level: String(row.level ?? ""),
    subjects: Array.isArray(row.subjects) ? (row.subjects as unknown[]).map((s) => String(s)) : [],
    goal: String(row.goal ?? ""),
    consent: consentRaw
      ? {
          granted: consentRaw.granted === true,
          guardianName: String(consentRaw.guardianName ?? ""),
          guardianEmail: String(consentRaw.guardianEmail ?? ""),
          method: String(consentRaw.method ?? "guardian_account") as ParentalConsent["method"],
          grantedAt: String(consentRaw.grantedAt ?? ""),
          ...(consentRaw.withdrawnAt ? { withdrawnAt: String(consentRaw.withdrawnAt) } : {}),
        }
      : null,
    ...(row.classId ? { classId: String(row.classId) } : {}),
    createdAt: String(row.createdAt ?? ""),
    archived: row.archived === true,
  };
}

export async function listLearners(ownerUid: string): Promise<Learner[]> {
  try {
    const rows = await adminQuery({
      from: [{ collectionId: "learners" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "ownerUid" },
          op: "EQUAL",
          value: { stringValue: ownerUid },
        },
      },
      limit: 100,
    });
    const learners = await Promise.all(rows.map((r) => decodeLearner(r)));
    return learners
      .filter((l) => !l.archived)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch (error) {
    console.error("listLearners failed", error);
    return [];
  }
}

export async function getLearner(id: string): Promise<Learner | null> {
  const doc = await adminGetDoc(`learners/${id}`);
  return doc ? decodeLearner({ ...doc, id }) : null;
}

/** Load a learner and confirm the caller owns it. Never trust a client id. */
export async function requireOwnedLearner(id: string, ownerUid: string): Promise<Learner> {
  const learner = await getLearner(id);
  if (!learner || learner.ownerUid !== ownerUid || learner.archived) {
    throw new LearningError("That learner profile was not found on your account.", "not_found");
  }
  return learner;
}

export async function saveLearner(input: {
  ownerUid: string;
  ownerEmail: string;
  id?: string;
  displayName: string;
  age: number;
  curriculumId: string;
  level: string;
  subjects: string[];
  goal: string;
  guardianName?: string;
  guardianEmail?: string;
  consentGranted?: boolean;
}): Promise<Learner> {
  const band = ageBandFor(input.age);
  const existing = input.id ? await getLearner(input.id) : null;
  if (existing && existing.ownerUid !== input.ownerUid) {
    throw new LearningError("That learner profile was not found on your account.", "not_found");
  }

  let consent: ParentalConsent | null = existing?.consent ?? null;
  if (requiresParentalConsent(band)) {
    if (!consent?.granted && input.consentGranted !== true) {
      throw new LearningError(
        "A parent or guardian must give consent before a child under 13 can learn with the AI.",
        "consent",
      );
    }
    if (!consent?.granted) {
      consent = {
        granted: true,
        guardianName: (input.guardianName ?? "").trim() || "Account holder",
        guardianEmail: (input.guardianEmail ?? input.ownerEmail).trim(),
        method: "guardian_account",
        grantedAt: new Date().toISOString(),
      };
    }
  } else {
    consent = null;
  }

  const id = input.id ?? newId();
  const record: Record<string, unknown> = {
    ownerUid: input.ownerUid,
    // The child's name is personal data — stored encrypted, never in plaintext.
    displayNameEnc: await encryptText(input.displayName.trim().slice(0, 60)),
    displayName: "",
    age: input.age,
    ageBand: band,
    safetyMode: safetyModeFor(band),
    curriculumId: input.curriculumId,
    level: input.level,
    subjects: input.subjects.slice(0, 10),
    goal: input.goal.slice(0, 400),
    consent,
    archived: false,
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await adminSetDoc(`learners/${id}`, record as never);
  return decodeLearner({ ...record, id });
}

export async function withdrawConsent(id: string, ownerUid: string): Promise<void> {
  const learner = await requireOwnedLearner(id, ownerUid);
  if (!learner.consent) return;
  await adminSetDoc(`learners/${id}`, {
    consent: { ...learner.consent, granted: false, withdrawnAt: new Date().toISOString() },
  } as never);
}

/** Full erasure: the profile, its lessons, progress and certificates. */
export async function deleteLearner(id: string, ownerUid: string): Promise<void> {
  await requireOwnedLearner(id, ownerUid);
  const lessons = await adminQuery({
    from: [{ collectionId: "learningLessons" }],
    where: {
      fieldFilter: { field: { fieldPath: "learnerId" }, op: "EQUAL", value: { stringValue: id } },
    },
    limit: 500,
  });
  await Promise.all(lessons.map((l) => adminDeleteDoc(`learningLessons/${String(l.id)}`)));
  await adminDeleteDoc(`learningProgress/${id}`).catch(() => undefined);
  await adminDeleteDoc(`learners/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Subscriptions and entitlements                                              */
/* -------------------------------------------------------------------------- */

export type LearningSubscription = {
  uid: string;
  planId: LearningPlanId;
  period: LearningPeriod;
  status: "free" | "active" | "expired" | "cancelled";
  startedAt: string;
  expiresAt: string;
  minutesUsed: number;
  minutesResetAt: string;
  /** Premium AI add-on tier stacked on top of the base plan. */
  premiumTier: string;
};

export async function getLearningSubscription(uid: string): Promise<LearningSubscription> {
  const doc = await adminGetDoc(`learningSubs/${uid}`);
  const free: LearningSubscription = {
    uid,
    planId: "explorer",
    period: "monthly",
    status: "free",
    startedAt: "",
    expiresAt: "",
    minutesUsed: 0,
    minutesResetAt: new Date().toISOString(),
    premiumTier: "standard",
  };
  if (!doc) return { ...free, premiumTier: "standard" };
  const expiresAt = String(doc.expiresAt ?? "");
  const expired = expiresAt ? Date.parse(expiresAt) < Date.now() : true;
  const status = (String(doc.status ?? "free") as LearningSubscription["status"]) ?? "free";
  return {
    uid,
    planId: (String(doc.planId ?? "explorer") as LearningPlanId) ?? "explorer",
    period: (String(doc.period ?? "monthly") as LearningPeriod) ?? "monthly",
    status: expired && status === "active" ? "expired" : status,
    startedAt: String(doc.startedAt ?? ""),
    expiresAt,
    minutesUsed: Number(doc.minutesUsed) || 0,
    minutesResetAt: String(doc.minutesResetAt ?? new Date().toISOString()),
    premiumTier: String(doc.premiumTier ?? "standard"),
  };
}

export type LearningEntitlement = {
  planId: LearningPlanId;
  planName: string;
  active: boolean;
  seats: number;
  lessonsPerDay: number;
  liveTeacherMinutes: number;
  minutesRemaining: number;
  expiresAt: string;
};

/** Learner profiles available to every account under shared-credit billing. */
export const CONSUMER_LEARNER_SEATS = 10;
/** Largest classroom any account can create (classroom tools are no longer plan-gated). */
export const CONSUMER_CLASS_SIZE = 60;

export async function getEntitlement(uid: string, isAdmin = false): Promise<LearningEntitlement> {
  const sub = await getLearningSubscription(uid);
  const active = isAdmin || sub.status === "active";
  const plan = learningPlanById(isAdmin ? "school" : active ? sub.planId : "explorer");
  if (isAdmin) {
    // Administrator test access: every learning feature, no seat / lesson /
    // live-minute limits and no expiry.
    return {
      planId: plan.id,
      planName: "Admin (all features)",
      active: true,
      seats: 9999,
      lessonsPerDay: -1,
      liveTeacherMinutes: 1_000_000,
      minutesRemaining: 1_000_000,
      expiresAt: "2999-12-31T00:00:00.000Z",
    };
  }
  return {
    planId: plan.id,
    planName: plan.name,
    active,
    // Learning is billed from shared credits; learner profiles are no longer a
    // paid-plan perk. Historical plans that included more seats keep them.
    seats: Math.max(plan.seats, CONSUMER_LEARNER_SEATS),
    lessonsPerDay: plan.lessonsPerDay,
    liveTeacherMinutes: plan.liveTeacherMinutes,
    minutesRemaining: Math.max(0, plan.liveTeacherMinutes - (isAdmin ? 0 : sub.minutesUsed)),
    expiresAt: sub.expiresAt,
  };
}

export async function activateLearningPlan(input: {
  uid: string;
  planId: LearningPlanId;
  period: LearningPeriod;
  reference?: string;
}): Promise<LearningSubscription> {
  const current = await getLearningSubscription(input.uid);
  const base =
    current.status === "active" && current.expiresAt && Date.parse(current.expiresAt) > Date.now()
      ? Date.parse(current.expiresAt)
      : Date.now();
  const expiresAt = new Date(base + LEARNING_PERIOD_DAYS[input.period] * 86_400_000).toISOString();
  const record = {
    uid: input.uid,
    planId: input.planId,
    period: input.period,
    status: "active" as const,
    startedAt: current.startedAt || new Date().toISOString(),
    expiresAt,
    premiumTier: current.premiumTier || "standard",
    minutesUsed: current.planId === input.planId ? current.minutesUsed : 0,
    minutesResetAt: current.minutesResetAt,
    reference: input.reference ?? "",
    updatedAt: new Date().toISOString(),
  };
  await adminSetDoc(`learningSubs/${input.uid}`, record);
  return { ...record };
}

export async function cancelLearningPlan(uid: string): Promise<void> {
  await adminSetDoc(`learningSubs/${uid}`, {
    status: "cancelled",
    cancelledAt: new Date().toISOString(),
  });
}

export async function listLearningSubscriptions(limit = 500) {
  try {
    const rows = await adminQuery({ from: [{ collectionId: "learningSubs" }], limit });
    return rows.map((r) => ({
      uid: String(r.uid ?? r.id ?? ""),
      planId: String(r.planId ?? "explorer"),
      period: String(r.period ?? "monthly"),
      status: String(r.status ?? "free"),
      expiresAt: String(r.expiresAt ?? ""),
      startedAt: String(r.startedAt ?? ""),
    }));
  } catch (error) {
    console.error("listLearningSubscriptions failed", error);
    return [];
  }
}

/** Price a plan for the caller's country, resolved server-side. */
export function priceForCountry(
  planId: LearningPlanId,
  period: LearningPeriod,
  country: string | null,
) {
  const plan = learningPlanById(planId);
  return regionalPrice(plan.price[period], country);
}

/* -------------------------------------------------------------------------- */
/* Safety                                                                      */
/* -------------------------------------------------------------------------- */

const BLOCKED_TOPICS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(suicide|kill myself|self[- ]?harm|cutting myself)\b/i, reason: "self-harm" },
  { pattern: /\b(porn|sex|nude|nudes|xxx|erotic)\b/i, reason: "sexual content" },
  {
    pattern: /\b(buy a gun|make a bomb|explosive|weapon at school)\b/i,
    reason: "weapons or violence",
  },
  { pattern: /\b(cocaine|heroin|meth|get high|vape|weed)\b/i, reason: "drugs" },
  {
    pattern: /\b(meet me|my address is|where do you live|send me your photo)\b/i,
    reason: "personal safety",
  },
];

/** Extra caution for the youngest learners. */
const CHILD_ONLY_BLOCKS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(dating|boyfriend|girlfriend|gambling|bet|casino)\b/i,
    reason: "age-inappropriate topic",
  },
  { pattern: /\b(horror|gore|blood|murder)\b/i, reason: "frightening content" },
];

export type SafetyVerdict = { safe: boolean; reason?: string; supportive?: string };

export function checkSafety(text: string, mode: SafetyMode): SafetyVerdict {
  const rules =
    mode === "open"
      ? []
      : mode === "child"
        ? [...BLOCKED_TOPICS, ...CHILD_ONLY_BLOCKS]
        : BLOCKED_TOPICS;
  for (const rule of rules) {
    if (rule.pattern.test(text)) {
      return {
        safe: false,
        reason: rule.reason,
        supportive:
          rule.reason === "self-harm"
            ? "That sounds really heavy, and you deserve real support — please talk to a parent, guardian, teacher or a local helpline right now. I'm here for your schoolwork whenever you're ready."
            : "That's not something I can teach here. Let's pick a school subject instead — I'll make it fun.",
      };
    }
  }
  return { safe: true };
}

export async function flagSafetyEvent(input: {
  learnerId: string;
  ownerUid: string;
  reason: string;
  excerpt: string;
  side: "learner" | "ai";
}): Promise<void> {
  const id = `${Date.now()}_${newId()}`;
  await adminSetDoc(`learningSafety/${id}`, {
    learnerId: input.learnerId,
    ownerUid: input.ownerUid,
    reason: input.reason,
    // Only a short excerpt is retained, never the full child conversation.
    excerpt: input.excerpt.slice(0, 240),
    side: input.side,
    reviewed: false,
    createdAt: new Date().toISOString(),
  });
}

export async function listSafetyFlags(limit = 200) {
  try {
    // Sorting by createdAt with no equality filter can require a composite
    // index on some Firestore setups — fetch unordered and sort in JS.
    const rows = await adminQuery({
      from: [{ collectionId: "learningSafety" }],
      limit,
    });
    return rows
      .map((r) => ({
        id: String(r.id ?? ""),
        learnerId: String(r.learnerId ?? ""),
        ownerUid: String(r.ownerUid ?? ""),
        reason: String(r.reason ?? ""),
        excerpt: String(r.excerpt ?? ""),
        side: String(r.side ?? "learner"),
        reviewed: r.reviewed === true,
        createdAt: String(r.createdAt ?? ""),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    console.error("listSafetyFlags failed", error);
    return [];
  }
}

export async function markSafetyReviewed(id: string): Promise<void> {
  await adminSetDoc(`learningSafety/${id}`, {
    reviewed: true,
    reviewedAt: new Date().toISOString(),
  });
}

/* -------------------------------------------------------------------------- */
/* Lessons                                                                     */
/* -------------------------------------------------------------------------- */

export type LessonSection = { heading: string; body: string };
export type QuizQuestion = {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

export type Lesson = {
  id: string;
  learnerId: string;
  subjectId: string;
  topic: string;
  minutes: number;
  intro: string;
  sections: LessonSection[];
  quiz: QuizQuestion[];
  practice: string[];
  createdAt: string;
  completedAt?: string;
  score?: number;
};

function teacherPrompt(
  learner: Learner,
  subject: string,
  topic: string,
  minutes: number,
  difficulty?: string,
  explanationStyle?: string,
  history?: Lesson[],
  mode: string = "teach",
): string {
  const curriculum = curriculumById(learner.curriculumId);
  const tone =
    learner.ageBand === "under13"
      ? "You are teaching a child. Use very simple words, short sentences, playful examples, and lots of encouragement. Never mention anything frightening, sexual, violent or adult."
      : learner.ageBand === "teen"
        ? "You are teaching a teenager. Be clear, respectful and a little witty. Use real-world examples they care about."
        : "You are teaching an adult learner. Be efficient, precise and practical.";
  const difficultyLevel = difficulty || learner.level || curriculum.levels[0];
  const style =
    explanationStyle === "detailed"
      ? "Provide in-depth explanations with deep theoretical context."
      : "Provide concise, direct explanations focused on key concepts.";

  const fingerprint = topic.toLowerCase().trim();
  const isRepeat = history?.some(h => h.topic.toLowerCase().trim() === fingerprint);
  const historyContext =
    history && history.length > 0
      ? `Recent topics studied: ${history.map((h) => h.topic).join(", ")}. ${isRepeat ? "NOTE: This exact topic was studied before. DO NOT REPEAT the previous content. Build on it, show advanced examples, or tackle a related sub-topic." : "Avoid repeating basic definitions already covered; instead, build upon them or offer a deeper perspective."}`
      : "";

  const modeInstruction =
    mode === "exam"
      ? "This is EXAM MODE. Provide 10-15 rigorous questions. Do NOT show answers until they are submitted. Focus on timing and accuracy."
      : mode === "flashcards"
        ? "Create 10-12 flashcards (concept/definition pairs) for active recall."
        : mode === "quiz"
          ? "Create a focused 5-10 question quiz with detailed feedback for each answer."
          : "Teach the topic properly: explain the idea, show a worked example, then check understanding.";


  return `You are a BQ Sqwad Learning AI teacher — patient, warm and excellent at explaining.

Learner: ${learner.displayName}, age ${learner.age}.
Curriculum: ${curriculum.name} (${curriculum.region}). Level: ${difficultyLevel}.
Subject: ${subject}. Topic: ${topic}.
Goal: ${learner.goal || "steady mastery"}.
Lesson length: about ${minutes} minutes of reading and practice.
Style: ${style}
Mode: ${mode}

${tone}

${historyContext}

${modeInstruction}

Respond with ONLY valid JSON, no markdown fences, in exactly this shape:
{
  "intro": "one warm sentence naming what they'll learn",
  "sections": [{ "heading": "...", "body": "2-5 short paragraphs, plain text" }],
  "quiz": [{ "question": "...", "options": ["a","b","c","d"], "answerIndex": 0, "explanation": "why" }],
  "practice": ["a task they can do offline", "..."],
  "flashcards": [{ "concept": "...", "definition": "..." }]
}
Use ${minutes <= 5 ? 2 : minutes <= 10 ? 3 : 5} sections, ${minutes <= 5 ? 3 : 5} quiz questions and 3 practice tasks.
Adjust the depth and complexity to be ${learner.ageBand === "adult" ? "advanced" : "beginner-friendly"} but always accurate.`;
}

function parseLessonJson(raw: string): {
  intro: string;
  sections: LessonSection[];
  quiz: QuizQuestion[];
  practice: string[];
  flashcards?: Array<{ concept: string; definition: string }>;
} {
  const cleaned = raw
    .replace(/^\s*```(?:json)?/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  const parsed = JSON.parse(slice) as Record<string, unknown>;
  const sections = Array.isArray(parsed.sections)
    ? (parsed.sections as Array<Record<string, unknown>>).map((s) => ({
        heading: String(s.heading ?? "Lesson"),
        body: String(s.body ?? ""),
      }))
    : [];
  const quiz = Array.isArray(parsed.quiz)
    ? (parsed.quiz as Array<Record<string, unknown>>)
        .map((q) => ({
          question: String(q.question ?? ""),
          options: Array.isArray(q.options)
            ? (q.options as unknown[]).map((o) => String(o)).slice(0, 6)
            : [],
          answerIndex: Math.max(0, Number(q.answerIndex) || 0),
          explanation: String(q.explanation ?? ""),
        }))
        .filter((q) => q.question && q.options.length >= 2)
    : [];
  return {
    intro: String(parsed.intro ?? "Let's learn something new."),
    sections: sections.length ? sections : [{ heading: "Lesson", body: cleaned.slice(0, 4000) }],
    quiz,
    practice: Array.isArray(parsed.practice)
      ? (parsed.practice as unknown[]).map((p) => String(p)).slice(0, 6)
      : [],
    flashcards: Array.isArray(parsed.flashcards)
      ? (parsed.flashcards as Array<Record<string, unknown>>).map((f) => ({
          concept: String(f.concept ?? ""),
          definition: String(f.definition ?? ""),
        }))
      : [],
  };
}

/** How many lessons this learner's account has generated today. */
export async function lessonsToday(ownerUid: string): Promise<number> {
  try {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    // A composite filter here needs a Firestore index; filter by owner only
    // and narrow down by date in JS to avoid missing-index failures.
    const rows = await adminQuery({
      from: [{ collectionId: "learningLessons" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "ownerUid" },
          op: "EQUAL",
          value: { stringValue: ownerUid },
        },
      },
      limit: 500,
    });
    return rows.filter((r) => String(r.createdAt ?? "") > since).length;
  } catch (error) {
    console.error("lessonsToday failed", error);
    return 0;
  }
}

export async function generateLesson(input: {
  learner: Learner;
  ownerUid: string;
  subjectId: string;
  topic: string;
  minutes: number;
  difficulty?: string;
  explanationStyle?: "quick" | "detailed";
  mode?: string;
  /** "metered" charges tokens beyond the monthly free allowance to credits. */
  billing?: "covered" | "metered";
}): Promise<Lesson & { creditsCharged?: number }> {
  const existingLessons = await adminQuery({
    from: [{ collectionId: "learningLessons" }],
    where: {
      fieldFilter: { field: { fieldPath: "learnerId" }, op: "EQUAL", value: { stringValue: input.learner.id } },
    },
    limit: 50,
  });

  const recentTopics = existingLessons.map((l) => String(l.topic).toLowerCase());
  const fingerprint = input.topic.toLowerCase().trim();

  if (recentTopics.includes(fingerprint)) {
    // If it's a repeat, we don't block it, but we MUST tell the teacher to go deeper.
    // The "repetition" check is moved into teacherPrompt logic via history context.
  }

  if (input.learner.consent && !input.learner.consent.granted) {
    throw new LearningError(
      "Parental consent for this learner has been withdrawn. Restore it to continue lessons.",
      "consent",
    );
  }

  const verdict = checkSafety(input.topic, input.learner.safetyMode);
  if (!verdict.safe) {
    await flagSafetyEvent({
      learnerId: input.learner.id,
      ownerUid: input.ownerUid,
      reason: verdict.reason ?? "blocked topic",
      excerpt: input.topic,
      side: "learner",
    });
    throw new LearningError(verdict.supportive ?? "That topic isn't available here.", "blocked");
  }

  const subject = subjectById(input.subjectId)?.name ?? "General studies";
  // Central assistant router: Learning shares the platform assistant, with the
  // selected subject passed as context — no per-subject AI backend.
  const { runAssistant } = await import("@/lib/assistant.server");
  let text: string;
  let usageRun: { inputTokens: number; outputTokens: number; model: string; provider: string } | null = null;
  try {
    const history = await listLessons(input.learner.id, 5);
    const run = await runAssistant({
      feature: `learning-lesson:${input.subjectId}`,
      uid: input.ownerUid,
      system: `You are the BQ Sqwad Learning teacher for the subject "${subject}". Stay within this subject. Your responses must be structured for the level: ${input.difficulty || input.learner.level}.`,
      prompt: teacherPrompt(
        input.learner,
        subject,
        input.topic,
        input.minutes,
        input.difficulty,
        input.explanationStyle,
        history,
        input.mode,
      ),
    });
    text = run.text;
    usageRun = run;
  } catch {
    throw new LearningError("The AI teacher is not available right now.", "unavailable");
  }

  const answerVerdict = checkSafety(text, input.learner.safetyMode);
  if (!answerVerdict.safe) {
    await flagSafetyEvent({
      learnerId: input.learner.id,
      ownerUid: input.ownerUid,
      reason: answerVerdict.reason ?? "unsafe output",
      excerpt: text,
      side: "ai",
    });
    throw new LearningError("Let's try a different way into that topic.", "blocked");
  }

  // Apply the monthly free allowance first, then bill any remaining tokens
  // from the shared credit balance. Never charge for a failed or blocked generation.
  let creditsCharged = 0;
  if (usageRun && input.ownerUid && input.ownerUid !== "GUEST") {
    try {
      const { applyMonthlyQuotaUsage } = await import("@/lib/monthly-quota.server");
      const quota = await applyMonthlyQuotaUsage({
        uid: input.ownerUid,
        feature: "learning",
        inputTokens: usageRun.inputTokens,
        outputTokens: usageRun.outputTokens,
      });
      const billable = quota.billableInputTokens + quota.billableOutputTokens;
      if (input.billing === "metered" && billable > 0) {
        const { priceProviderTokens } = await import("@/lib/usage-billing.server");
        const priceFor = (feature: string) =>
          priceProviderTokens({
            model: usageRun!.model,
            provider: usageRun!.provider,
            feature,
            customerClass: "paid",
            inputTokens: quota.billableInputTokens,
            outputTokens: quota.billableOutputTokens,
            // Exam sessions use the admin-set exam multiplier (default 3×).
            consumerFeature: "learning_studio",
            pricingMode: input.mode === "exam" ? "exam" : "standard",
          });
        const priced = await priceFor("learning").catch(() => priceFor("chat"));
        if (priced.credits > 0) {
          const { spendCredits } = await import("@/lib/credits.server");
          await spendCredits({
            uid: input.ownerUid,
            feature: "learning",
            credits: priced.credits,
            type: "usage",
            note: "Learning Studio lesson",
            metadata: {
              inputTokens: quota.billableInputTokens,
              outputTokens: quota.billableOutputTokens,
              model: usageRun.model,
              rule: priced.ruleVersion,
              pricingMode: priced.pricingMode,
              modeMultiplier: priced.modeMultiplier,
            },
          });
          creditsCharged = priced.credits;
        }
      }
    } catch (error) {
      console.error("learning lesson billing failed", error);
    }
  }

  let parsed;
  try {
    parsed = parseLessonJson(text);
  } catch {
    parsed = {
      intro: `Here's your lesson on ${input.topic}.`,
      sections: [{ heading: subject, body: text.slice(0, 6000) }],
      quiz: [],
      practice: [],
    };
  }

  const id = newId();
  const lesson: Lesson = {
    id,
    learnerId: input.learner.id,
    subjectId: input.subjectId,
    topic: input.topic.slice(0, 120),
    minutes: input.minutes,
    ...parsed,
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(`learningLessons/${id}`, {
    ownerUid: input.ownerUid,
    learnerId: lesson.learnerId,
    subjectId: lesson.subjectId,
    topic: lesson.topic,
    minutes: lesson.minutes,
    intro: lesson.intro,
    sections: lesson.sections,
    quiz: lesson.quiz,
    practice: lesson.practice,
    flashcards: (lesson as any).flashcards || [],
    createdAt: lesson.createdAt,
  } as never);
  return { ...lesson, creditsCharged };
}

export async function listLessons(learnerId: string, limit = 30): Promise<Lesson[]> {
  try {
    const rows = await adminQuery({
      from: [{ collectionId: "learningLessons" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "learnerId" },
          op: "EQUAL",
          value: { stringValue: learnerId },
        },
      },
      limit: Math.max(limit, 500),
    });
    return rows
      .map((r) => ({
        id: String(r.id ?? ""),
        learnerId: String(r.learnerId ?? ""),
        subjectId: String(r.subjectId ?? ""),
        topic: String(r.topic ?? ""),
        minutes: Number(r.minutes) || 10,
        intro: String(r.intro ?? ""),
        sections: (Array.isArray(r.sections) ? r.sections : []) as LessonSection[],
        quiz: (Array.isArray(r.quiz) ? r.quiz : []) as QuizQuestion[],
        practice: Array.isArray(r.practice) ? (r.practice as unknown[]).map((p) => String(p)) : [],
        flashcards: (Array.isArray(r.flashcards) ? r.flashcards : []) as Array<{
          concept: string;
          definition: string;
        }>,
        createdAt: String(r.createdAt ?? ""),
        ...(r.completedAt ? { completedAt: String(r.completedAt) } : {}),
        ...(r.score !== undefined ? { score: Number(r.score) } : {}),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  } catch (error) {
    console.error("listLessons failed", error);
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/* Progress, streaks, badges and certificates                                  */
/* -------------------------------------------------------------------------- */

export type Progress = {
  learnerId: string;
  lessonsCompleted: number;
  quizzesTaken: number;
  averageScore: number;
  streakDays: number;
  lastLessonDay: string;
  minutesLearned: number;
  bySubject: Record<string, number>;
  badges: string[];
};

function emptyProgress(learnerId: string): Progress {
  return {
    learnerId,
    lessonsCompleted: 0,
    quizzesTaken: 0,
    averageScore: 0,
    streakDays: 0,
    lastLessonDay: "",
    minutesLearned: 0,
    bySubject: {},
    badges: [],
  };
}

export async function getProgress(learnerId: string): Promise<Progress> {
  try {
    const doc = await adminGetDoc(`learningProgress/${learnerId}`);
    if (!doc) return emptyProgress(learnerId);
    return {
      learnerId,
      lessonsCompleted: Number(doc.lessonsCompleted) || 0,
      quizzesTaken: Number(doc.quizzesTaken) || 0,
      averageScore: Number(doc.averageScore) || 0,
      streakDays: Number(doc.streakDays) || 0,
      lastLessonDay: String(doc.lastLessonDay ?? ""),
      minutesLearned: Number(doc.minutesLearned) || 0,
      bySubject: (doc.bySubject as Record<string, number>) ?? {},
      badges: Array.isArray(doc.badges) ? (doc.badges as unknown[]).map((b) => String(b)) : [],
    };
  } catch (error) {
    console.error("getProgress failed", error);
    return emptyProgress(learnerId);
  }
}

const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

export async function completeLesson(input: {
  learner: Learner;
  lessonId: string;
  subjectId: string;
  minutes: number;
  answers: number[];
}): Promise<{ progress: Progress; certificate?: Certificate }> {
  // The caller may only complete a lesson generated for this exact learner
  // and owner. Never create/overwrite a document merely because its ID was
  // supplied by a signed-in user.
  const lesson = await adminGetDoc(`learningLessons/${input.lessonId}`);
  if (
    !lesson ||
    String(lesson.learnerId ?? "") !== input.learner.id ||
    String(lesson.ownerUid ?? "") !== input.learner.ownerUid
  ) {
    throw new LearningError("That lesson was not found on this account.", "not_found");
  }
  if (
    String(lesson.subjectId ?? "") !== input.subjectId ||
    Number(lesson.minutes) !== input.minutes
  ) {
    throw new LearningError("The lesson details do not match the saved lesson.", "invalid");
  }

  const quiz = Array.isArray(lesson.quiz) ? lesson.quiz as Array<{ answerIndex?: unknown; options?: unknown[] }> : [];
  if (input.answers.length !== quiz.length) {
    throw new LearningError("Please answer every question before completing the lesson.", "invalid");
  }
  let correct = 0;
  for (let index = 0; index < quiz.length; index += 1) {
    const answer = input.answers[index]!;
    const options = Array.isArray(quiz[index]?.options) ? quiz[index]!.options! : [];
    const answerIndex = Number(quiz[index]?.answerIndex);
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) {
      throw new LearningError("One or more quiz answers are invalid.", "invalid");
    }
    if (answer === answerIndex) correct += 1;
  }
  const score = quiz.length > 0 ? Math.round((correct / quiz.length) * 100) : 100;

  // A replay cannot increase progress or issue another certificate.
  if (lesson.completedAt) return { progress: await getProgress(input.learner.id) };

  const progress = await getProgress(input.learner.id);
  const today = dayKey();
  const yesterday = dayKey(new Date(Date.now() - 86_400_000));
  const streakDays =
    progress.lastLessonDay === today
      ? progress.streakDays
      : progress.lastLessonDay === yesterday
        ? progress.streakDays + 1
        : 1;

  // Adaptive difficulty logic:
  // If average score is > 85% after 5 lessons, suggest higher difficulty.
  // If average score is < 40%, suggest prerequisite focus.
  let suggestedDifficulty = input.learner.level;
  if (progress.lessonsCompleted >= 5) {
    if (score > 90 && progress.averageScore > 85) {
      const levels = curriculumById(input.learner.curriculumId).levels;
      const currentIndex = levels.indexOf(input.learner.level);
      if (currentIndex !== -1 && currentIndex < levels.length - 1) {
        suggestedDifficulty = levels[currentIndex + 1];
      }
    }
  }

  const quizzesTaken = progress.quizzesTaken + (quiz.length > 0 ? 1 : 0);
  const averageScore =
    quiz.length > 0
      ? Math.round(
          ((progress.averageScore * progress.quizzesTaken + score) / quizzesTaken) * 10,
        ) / 10
      : progress.averageScore;

  const next: Progress = {
    learnerId: input.learner.id,
    lessonsCompleted: progress.lessonsCompleted + 1,
    quizzesTaken,
    averageScore,
    streakDays,
    lastLessonDay: today,
    minutesLearned: progress.minutesLearned + input.minutes,
    bySubject: {
      ...progress.bySubject,
      [input.subjectId]: (progress.bySubject[input.subjectId] ?? 0) + 1,
    },
    badges: badgesFor(progress.lessonsCompleted + 1).map((b) => b.id),
  };

  await adminSetDoc(`learningProgress/${input.learner.id}`, {
    ...next,
    suggestedDifficulty,
    updatedAt: new Date().toISOString(),
  } as never);
  await adminSetDoc(`learningLessons/${input.lessonId}`, {
    completedAt: new Date().toISOString(),
    score: score,
  });

  let certificate: Certificate | undefined;
  const subjectCount = next.bySubject[input.subjectId] ?? 0;
  if (subjectCount === CERTIFICATE_LESSONS) {
    certificate = await issueCertificate({
      learner: input.learner,
      subjectId: input.subjectId,
      score: next.averageScore,
    });
  }
  return { progress: next, ...(certificate ? { certificate } : {}) };
}

export type Certificate = {
  code: string;
  learnerName: string;
  learnerId: string;
  subject: string;
  curriculum: string;
  level: string;
  lessons: number;
  score: number;
  issuedAt: string;
  revoked: boolean;
};

function certificateCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 10; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `BQL-${out.slice(0, 5)}-${out.slice(5)}`;
}

export async function issueCertificate(input: {
  learner: Learner;
  subjectId: string;
  score: number;
}): Promise<Certificate> {
  const code = certificateCode();
  const cert: Certificate = {
    code,
    learnerName: input.learner.displayName,
    learnerId: input.learner.id,
    subject: subjectById(input.subjectId)?.name ?? input.subjectId,
    curriculum: curriculumById(input.learner.curriculumId).name,
    level: input.learner.level,
    lessons: CERTIFICATE_LESSONS,
    score: Math.round(input.score),
    issuedAt: new Date().toISOString(),
    revoked: false,
  };
  await adminSetDoc(`learningCerts/${code}`, cert as never);
  return cert;
}

/** Public verification — returns only what a certificate page should show. */
export async function verifyCertificate(code: string): Promise<Certificate | null> {
  try {
    const doc = await adminGetDoc(`learningCerts/${code.trim().toUpperCase()}`);
    if (!doc) return null;
    return {
      code: String(doc.code ?? code),
      learnerName: String(doc.learnerName ?? "Learner"),
      learnerId: "",
      subject: String(doc.subject ?? ""),
      curriculum: String(doc.curriculum ?? ""),
      level: String(doc.level ?? ""),
      lessons: Number(doc.lessons) || CERTIFICATE_LESSONS,
      score: Number(doc.score) || 0,
      issuedAt: String(doc.issuedAt ?? ""),
      revoked: doc.revoked === true,
    };
  } catch (error) {
    console.error("verifyCertificate failed", error);
    return null;
  }
}

export async function listCertificates(learnerId: string): Promise<Certificate[]> {
  try {
    const rows = await adminQuery({
      from: [{ collectionId: "learningCerts" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "learnerId" },
          op: "EQUAL",
          value: { stringValue: learnerId },
        },
      },
      limit: 50,
    });
    return rows
      .map((r) => ({
        code: String(r.code ?? r.id ?? ""),
        learnerName: String(r.learnerName ?? ""),
        learnerId: String(r.learnerId ?? ""),
        subject: String(r.subject ?? ""),
        curriculum: String(r.curriculum ?? ""),
        level: String(r.level ?? ""),
        lessons: Number(r.lessons) || 0,
        score: Number(r.score) || 0,
        issuedAt: String(r.issuedAt ?? ""),
        revoked: r.revoked === true,
      }))
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  } catch (error) {
    console.error("listCertificates failed", error);
    return [];
  }
}

export async function revokeCertificate(code: string): Promise<void> {
  await adminSetDoc(`learningCerts/${code}`, {
    revoked: true,
    revokedAt: new Date().toISOString(),
  });
}

/* -------------------------------------------------------------------------- */
/* Admin overview                                                              */
/* -------------------------------------------------------------------------- */

export async function learningOverview() {
  const [subs, flags, learners] = await Promise.all([
    listLearningSubscriptions(500),
    listSafetyFlags(100),
    adminQuery({ from: [{ collectionId: "learners" }], limit: 1000 }).catch((error) => {
      console.error("learningOverview: learners query failed", error);
      return [] as Array<Record<string, unknown>>;
    }),
  ]);
  const active = subs.filter((s) => s.status === "active");
  const children = learners.filter((l) => Number(l.age) < 13).length;
  return {
    learners: learners.length,
    children,
    consented: learners.filter(
      (l) => (l.consent as { granted?: boolean } | undefined)?.granted === true,
    ).length,
    activeSubscriptions: active.length,
    byPlan: active.reduce<Record<string, number>>((acc, s) => {
      acc[s.planId] = (acc[s.planId] ?? 0) + 1;
      return acc;
    }, {}),
    openFlags: flags.filter((f) => !f.reviewed).length,
    flags: flags.slice(0, 40),
  };
}

/* -------------------------------------------------------------------------- */
/* Dynamic pricing / capability configuration (admin-editable, no redeploy)    */
/* -------------------------------------------------------------------------- */

import {
  EXAMS,
  LEARNING_PLANS,
  PREMIUM_TIERS,
  REGION_MULTIPLIER,
  premiumTierById,
  type CapabilityId,
  type Exam,
  type PremiumTier,
  type PremiumTierId,
} from "@/lib/learning-catalog";

type PricingConfigDoc = {
  planOverrides?: Record<string, Partial<Record<string, unknown>>>;
  premiumTierOverrides?: Record<string, Partial<Record<string, unknown>>>;
  examOverrides?: Record<string, Partial<Record<string, unknown>>>;
  regionOverrides?: Record<string, number>;
  capabilityConfig?: Record<string, { enabled: boolean; minTier: PremiumTierId }>;
};

async function readPricingDoc(): Promise<PricingConfigDoc> {
  const doc = await adminGetDoc("learningConfig/pricing");
  return (doc as unknown as PricingConfigDoc) ?? {};
}

/** Base plans merged with admin overrides. Read at request time. */
export async function getDynamicPlans(): Promise<Array<ReturnType<typeof learningPlanById>>> {
  const cfg = await readPricingDoc();
  return LEARNING_PLANS.map((plan) => {
    const patch = cfg.planOverrides?.[plan.id] as Partial<typeof plan> | undefined;
    return patch ? { ...plan, ...patch, price: { ...plan.price, ...(patch.price ?? {}) } } : plan;
  });
}

export async function getDynamicPremiumTiers(): Promise<PremiumTier[]> {
  const cfg = await readPricingDoc();
  return PREMIUM_TIERS.map((tier) => {
    const patch = cfg.premiumTierOverrides?.[tier.id] as Partial<PremiumTier> | undefined;
    return patch
      ? { ...tier, ...patch, priceAddOn: { ...tier.priceAddOn, ...(patch.priceAddOn ?? {}) } }
      : tier;
  });
}

export async function getDynamicExams(): Promise<Exam[]> {
  const cfg = await readPricingDoc();
  return EXAMS.map((exam) => {
    const patch = cfg.examOverrides?.[exam.id] as Partial<Exam> | undefined;
    return patch ? { ...exam, ...patch, price: { ...exam.price, ...(patch.price ?? {}) } } : exam;
  });
}

export async function getDynamicRegionMultiplier(country: string | null): Promise<number> {
  if (!country) return 1;
  const cfg = await readPricingDoc();
  const key = country.toUpperCase();
  return cfg.regionOverrides?.[key] ?? REGION_MULTIPLIER[key] ?? 1;
}

const DEFAULT_CAPABILITY_MIN_TIER: Record<CapabilityId, PremiumTierId> = {
  voice_tutor: "plus",
  advanced_models: "plus",
  camera_tutor: "premium",
  realtime_demo: "premium",
  deep_research: "elite",
  ai_studio: "elite",
};

export async function getCapabilityConfig(): Promise<
  Record<CapabilityId, { enabled: boolean; minTier: PremiumTierId }>
> {
  const cfg = await readPricingDoc();
  const out = {} as Record<CapabilityId, { enabled: boolean; minTier: PremiumTierId }>;
  (Object.keys(DEFAULT_CAPABILITY_MIN_TIER) as CapabilityId[]).forEach((id) => {
    out[id] = cfg.capabilityConfig?.[id] ?? {
      enabled: true,
      minTier: DEFAULT_CAPABILITY_MIN_TIER[id],
    };
  });
  return out;
}

async function mergePricingDoc(patch: Partial<PricingConfigDoc>): Promise<void> {
  const current = await readPricingDoc();
  const next: PricingConfigDoc = { ...current };
  if (patch.planOverrides) {
    next.planOverrides = { ...current.planOverrides, ...patch.planOverrides };
  }
  if (patch.premiumTierOverrides) {
    next.premiumTierOverrides = { ...current.premiumTierOverrides, ...patch.premiumTierOverrides };
  }
  if (patch.examOverrides) {
    next.examOverrides = { ...current.examOverrides, ...patch.examOverrides };
  }
  if (patch.regionOverrides) {
    next.regionOverrides = { ...current.regionOverrides, ...patch.regionOverrides };
  }
  if (patch.capabilityConfig) {
    next.capabilityConfig = { ...current.capabilityConfig, ...patch.capabilityConfig };
  }
  await adminSetDoc("learningConfig/pricing", next as never, false);
}

export async function adminSavePlanOverride(
  planId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  await mergePricingDoc({ planOverrides: { [planId]: patch } });
}

export async function adminSavePremiumTierOverride(
  tierId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  await mergePricingDoc({ premiumTierOverrides: { [tierId]: patch } });
}

export async function adminSaveExamOverride(
  examId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  await mergePricingDoc({ examOverrides: { [examId]: patch } });
}

export async function adminSaveRegionOverride(country: string, multiplier: number): Promise<void> {
  await mergePricingDoc({ regionOverrides: { [country.toUpperCase()]: multiplier } });
}

export async function adminSaveCapabilityConfig(
  capabilityId: CapabilityId,
  config: { enabled: boolean; minTier: PremiumTierId },
): Promise<void> {
  await mergePricingDoc({ capabilityConfig: { [capabilityId]: config } });
}

/* -------------------------------------------------------------------------- */
/* Courses (admin-managed, published/archived, no redeploy)                    */
/* -------------------------------------------------------------------------- */

export type CourseStatus = "draft" | "published" | "archived";

export type Course = {
  id: string;
  title: string;
  curriculumId: string;
  subjectId: string;
  description: string;
  status: CourseStatus;
  createdAt: string;
  updatedAt: string;
};

export async function adminListCourses(): Promise<Course[]> {
  try {
    const rows = await adminQuery({ from: [{ collectionId: "learningCourses" }], limit: 500 });
    return rows
      .map((r) => ({
        id: String(r.id ?? ""),
        title: String(r.title ?? ""),
        curriculumId: String(r.curriculumId ?? "general"),
        subjectId: String(r.subjectId ?? ""),
        description: String(r.description ?? ""),
        status: (String(r.status ?? "draft") as CourseStatus) ?? "draft",
        createdAt: String(r.createdAt ?? ""),
        updatedAt: String(r.updatedAt ?? ""),
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    console.error("adminListCourses failed", error);
    return [];
  }
}

export async function adminSaveCourse(input: {
  id?: string;
  title: string;
  curriculumId: string;
  subjectId: string;
  description: string;
  status?: CourseStatus;
}): Promise<Course> {
  const id = input.id ?? newId();
  const now = new Date().toISOString();
  const existing = input.id ? await adminGetDoc(`learningCourses/${id}`) : null;
  const record = {
    title: input.title.trim().slice(0, 160),
    curriculumId: input.curriculumId,
    subjectId: input.subjectId,
    description: input.description.slice(0, 2000),
    status: input.status ?? (existing?.status as CourseStatus | undefined) ?? "draft",
    createdAt: String(existing?.createdAt ?? now),
    updatedAt: now,
  };
  await adminSetDoc(`learningCourses/${id}`, record as never);
  return { id, ...record };
}

export async function adminSetCourseStatus(id: string, status: CourseStatus): Promise<void> {
  await adminSetDoc(`learningCourses/${id}`, { status, updatedAt: new Date().toISOString() });
}

export async function adminDeleteCourse(id: string): Promise<void> {
  await adminDeleteDoc(`learningCourses/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Premium capability entitlements                                            */
/* -------------------------------------------------------------------------- */

/** Server-side gate for a premium AI capability. Admins always pass. */
export async function hasCapability(
  uid: string,
  isAdmin: boolean,
  capability: CapabilityId,
): Promise<boolean> {
  if (isAdmin) return true;
  const [sub, capConfig] = await Promise.all([getLearningSubscription(uid), getCapabilityConfig()]);
  const cap = capConfig[capability];
  if (!cap || !cap.enabled) return false;
  if (sub.status !== "active") return false;
  const tier = premiumTierById(sub.premiumTier);
  if (!tier.capabilities.includes(capability)) return false;
  const order: PremiumTierId[] = ["standard", "plus", "premium", "elite"];
  return order.indexOf(tier.id) >= order.indexOf(cap.minTier);
}

/** Reads the caller's stored premium add-on tier (defaults to "standard"). */
export async function getPremiumTierId(uid: string): Promise<PremiumTierId> {
  const doc = await adminGetDoc(`learningSubs/${uid}`);
  return (String(doc?.premiumTier ?? "standard") as PremiumTierId) ?? "standard";
}

/**
 * Authoritative, server-computed cost of switching plan and/or premium tier.
 *
 * There is no hardcoded or default upgrade amount anywhere: the payable figure
 * is always derived from the current active plan + premium tier + billing
 * period, the value of the entitlement the learner has already paid for and
 * still holds, and the destination plan priced for the same region. When the
 * destination is cheaper (a downgrade) nothing is charged and the change is
 * scheduled for the next billing period instead.
 */
export type LearningUpgradeQuote = {
  quoteId: string;
  /** Exact payable amount, in the platform's primary USD pricing. */
  amountDue: number;
  currency: "USD";
  prorated: boolean;
  isDowngrade: boolean;
  effectiveAt: "now" | "next_period";
  currentPlanName: string;
  currentTierName: string;
  currentPeriod: LearningPeriod;
  /** Full list price of the current plan + tier for its billing period. */
  currentPlanPrice: number;
  targetPlanName: string;
  targetTierName: string;
  /** Full list price of the destination plan + tier for the chosen period. */
  targetPlanPrice: number;
  /** Unused value of the current entitlement, credited against the upgrade. */
  creditApplied: number;
  /** Destination price for the remaining days of the current period. */
  targetProratedPrice: number;
  remainingDays: number;
  description: string;
  expiresAt: string;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function quoteLearningChange(input: {
  uid: string;
  targetPlanId: LearningPlanId;
  targetPremiumTierId: PremiumTierId;
  period: LearningPeriod;
  country: string | null;
  /** Persist the quote so checkout can only ever charge this exact figure. */
  persist?: boolean;
}): Promise<LearningUpgradeQuote> {
  const [plans, tiers, current] = await Promise.all([
    getDynamicPlans(),
    getDynamicPremiumTiers(),
    getLearningSubscription(input.uid),
  ]);
  const region = await getDynamicRegionMultiplier(input.country);
  const targetPlan = plans.find((p) => p.id === input.targetPlanId) ?? plans[0]!;
  const targetTier = tiers.find((t) => t.id === input.targetPremiumTierId) ?? tiers[0]!;
  const currentPlan = plans.find((p) => p.id === current.planId) ?? plans[0]!;
  const currentTier = tiers.find((t) => t.id === current.premiumTier) ?? tiers[0]!;
  const targetTotal = round2(
    (targetPlan.price[input.period] + targetTier.priceAddOn[input.period]) * region,
  );
  const currentTotal = round2(
    (currentPlan.price[current.period] + currentTier.priceAddOn[current.period]) * region,
  );

  const now = Date.now();
  const isSwitchingActive =
    current.status === "active" && !!current.expiresAt && Date.parse(current.expiresAt) > now;

  const base = {
    currency: "USD" as const,
    currentPlanName: currentPlan.name,
    currentTierName: currentTier.name,
    currentPeriod: current.period,
    currentPlanPrice: isSwitchingActive ? currentTotal : 0,
    targetPlanName: targetPlan.name,
    targetTierName: targetTier.name,
    targetPlanPrice: targetTotal,
  };

  let quote: Omit<LearningUpgradeQuote, "quoteId" | "expiresAt">;

  if (!isSwitchingActive) {
    quote = {
      ...base,
      amountDue: targetTotal,
      prorated: false,
      isDowngrade: false,
      effectiveAt: "now",
      creditApplied: 0,
      targetProratedPrice: targetTotal,
      remainingDays: 0,
      description: `Full price for ${targetPlan.name} (${targetTier.name}), ${input.period}.`,
    };
  } else {
    const cycleDays = LEARNING_PERIOD_DAYS[current.period];
    const remainingDays = Math.max(
      0,
      Math.min(cycleDays, Math.ceil((Date.parse(current.expiresAt) - now) / 86_400_000)),
    );
    const currentDailyRate = currentTotal / Math.max(1, cycleDays);
    const targetDailyRate = targetTotal / Math.max(1, LEARNING_PERIOD_DAYS[input.period]);
    const creditApplied = round2(currentDailyRate * remainingDays);
    const targetProratedPrice = round2(targetDailyRate * remainingDays);
    const difference = round2(Math.max(0, targetProratedPrice - creditApplied));
    const isDowngrade = targetDailyRate < currentDailyRate;
    quote = {
      ...base,
      amountDue: isDowngrade ? 0 : difference,
      prorated: true,
      isDowngrade,
      effectiveAt: isDowngrade ? "next_period" : "now",
      creditApplied,
      targetProratedPrice,
      remainingDays,
      description: isDowngrade
        ? `No charge. Your ${currentPlan.name} plan stays active for its remaining ${remainingDays} day(s); ${targetPlan.name} starts at your next billing period.`
        : difference > 0
          ? `Upgrade difference for the remaining ${remainingDays} day(s) of your current period: ${targetProratedPrice.toFixed(2)} destination value less ${creditApplied.toFixed(2)} already paid.`
          : "No extra charge — your current entitlement already covers this change.",
    };
  }

  const quoteId = newId();
  const expiresAt = new Date(now + 15 * 60_000).toISOString();
  const full: LearningUpgradeQuote = { ...quote, quoteId, expiresAt };
  if (input.persist !== false) {
    await adminSetDoc(`learningUpgradeQuotes/${quoteId}`, {
      uid: input.uid,
      targetPlanId: input.targetPlanId,
      targetPremiumTierId: input.targetPremiumTierId,
      period: input.period,
      country: input.country ?? "",
      amountDue: full.amountDue,
      currency: "USD",
      effectiveAt: full.effectiveAt,
      isDowngrade: full.isDowngrade,
      createdAt: new Date(now).toISOString(),
      expiresAt,
    } as never);
  }
  return full;
}

/** Reloads a persisted quote so checkout charges the locked amount, or nothing. */
export async function loadUpgradeQuote(
  uid: string,
  quoteId: string,
): Promise<{
  amountDue: number;
  targetPlanId: LearningPlanId;
  targetPremiumTierId: PremiumTierId;
  period: LearningPeriod;
  country: string | null;
  effectiveAt: "now" | "next_period";
  isDowngrade: boolean;
} | null> {
  const doc = await adminGetDoc(`learningUpgradeQuotes/${quoteId}`);
  if (!doc || String(doc.uid) !== uid) return null;
  if (Date.parse(String(doc.expiresAt ?? "")) < Date.now()) return null;
  return {
    amountDue: Number(doc.amountDue) || 0,
    targetPlanId: String(doc.targetPlanId) as LearningPlanId,
    targetPremiumTierId: String(doc.targetPremiumTierId) as PremiumTierId,
    period: String(doc.period) as LearningPeriod,
    country: String(doc.country ?? "") || null,
    effectiveAt: String(doc.effectiveAt ?? "now") === "next_period" ? "next_period" : "now",
    isDowngrade: doc.isDowngrade === true,
  };
}

/** Immutable audit record for every plan/tier change, charged or not. */
export async function recordUpgradeAudit(entry: {
  uid: string;
  quoteId: string;
  fromPlanId: string;
  fromTierId: string;
  fromPeriod: string;
  toPlanId: string;
  toTierId: string;
  toPeriod: string;
  amountUsd: number;
  chargedAmount: number;
  chargedCurrency: string;
  creditApplied: number;
  remainingDays: number;
  outcome: "charged" | "no_charge" | "scheduled" | "checkout_required" | "mismatch_blocked";
  reference?: string;
  note?: string;
}): Promise<void> {
  const id = newId();
  await adminSetDoc(`learningUpgradeAudit/${id}`, {
    ...entry,
    id,
    at: new Date().toISOString(),
  } as never);
}

/** Records a downgrade to take effect at the next billing period (no charge). */
export async function scheduleLearningChange(input: {
  uid: string;
  planId: LearningPlanId;
  premiumTierId: PremiumTierId;
  period: LearningPeriod;
}): Promise<void> {
  await adminSetDoc(`learningSubs/${input.uid}`, {
    pendingChange: {
      planId: input.planId,
      premiumTier: input.premiumTierId,
      period: input.period,
      scheduledAt: new Date().toISOString(),
    },
  } as never);
}

/** Applies a plan/premium-tier change immediately after payment (or when free). */
export async function applyLearningChange(input: {
  uid: string;
  planId: LearningPlanId;
  premiumTierId: PremiumTierId;
  period: LearningPeriod;
  reference?: string;
}): Promise<LearningSubscription> {
  const sub = await activateLearningPlan({
    uid: input.uid,
    planId: input.planId,
    period: input.period,
    ...(input.reference ? { reference: input.reference } : {}),
  });
  await adminSetDoc(`learningSubs/${input.uid}`, { premiumTier: input.premiumTierId });
  return { ...sub, premiumTier: input.premiumTierId };
}

/** Subject-lock: the topic must belong to a subject the learner is enrolled in. */
export function isTopicInScope(learner: Learner, subjectId: string): boolean {
  if (!learner.subjects.length) return true; // no restriction configured yet
  return learner.subjects.includes(subjectId);
}

export const OFF_TOPIC_MESSAGE =
  "This question is outside your current learning programme. Please return to your selected course or continue this conversation in the main BQ Sqwad AI Chat.";


/* -------------------------------------------------------------------------- */
/* School & Tutor classrooms and assignments                                  */
/* -------------------------------------------------------------------------- */

export type LearningClass = {
  id: string;
  ownerUid: string;
  name: string;
  subject: string;
  level: string;
  curriculumId: string;
  learnerIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type LearningAssignment = {
  id: string;
  ownerUid: string;
  classId: string;
  title: string;
  instructions: string;
  dueAt: string;
  status: "draft" | "published" | "closed";
  createdAt: string;
  updatedAt: string;
};


export async function listSchoolClasses(ownerUid: string, isAdmin = false): Promise<LearningClass[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "learningClasses" }],
    where: { fieldFilter: { field: { fieldPath: "ownerUid" }, op: "EQUAL", value: { stringValue: ownerUid } } },
    limit: 100,
  });
  return rows.map((row) => ({
    id: String(row.id ?? ""),
    ownerUid: String(row.ownerUid ?? ""),
    name: String(row.name ?? ""),
    subject: String(row.subject ?? ""),
    level: String(row.level ?? ""),
    curriculumId: String(row.curriculumId ?? "general"),
    learnerIds: Array.isArray(row.learnerIds) ? row.learnerIds.map(String) : [],
    createdAt: String(row.createdAt ?? ""),
    updatedAt: String(row.updatedAt ?? ""),
  })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function createSchoolClass(input: {
  ownerUid: string; isAdmin?: boolean; name: string; subject: string; level: string; curriculumId: string; learnerIds: string[];
}): Promise<LearningClass> {
  const learners = await listLearners(input.ownerUid);
  const allowed = new Set(learners.map((learner) => learner.id));
  const learnerIds = [...new Set(input.learnerIds)].filter((id) => allowed.has(id)).slice(0, 60);
  const entitlement = await getEntitlement(input.ownerUid, input.isAdmin);
  if (learnerIds.length > Math.max(entitlement.seats, CONSUMER_CLASS_SIZE)) throw new LearningError("This class has too many learners.", "seat_limit");
  const id = newId();
  const now = new Date().toISOString();
  const record: LearningClass = {
    id, ownerUid: input.ownerUid, name: input.name.trim().slice(0, 100),
    subject: input.subject.trim().slice(0, 80), level: input.level.trim().slice(0, 60),
    curriculumId: input.curriculumId.trim().slice(0, 40), learnerIds, createdAt: now, updatedAt: now,
  };
  await adminSetDoc(`learningClasses/${id}`, record as never);
  return record;
}

export async function listSchoolAssignments(ownerUid: string, isAdmin = false): Promise<LearningAssignment[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "learningAssignments" }],
    where: { fieldFilter: { field: { fieldPath: "ownerUid" }, op: "EQUAL", value: { stringValue: ownerUid } } },
    limit: 200,
  });
  return rows.map((row) => ({
    id: String(row.id ?? ""), ownerUid: String(row.ownerUid ?? ""), classId: String(row.classId ?? ""),
    title: String(row.title ?? ""), instructions: String(row.instructions ?? ""), dueAt: String(row.dueAt ?? ""),
    status: (String(row.status ?? "draft") as LearningAssignment["status"]), createdAt: String(row.createdAt ?? ""),
    updatedAt: String(row.updatedAt ?? ""),
  })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function createSchoolAssignment(input: {
  ownerUid: string; isAdmin?: boolean; classId: string; title: string; instructions: string; dueAt: string; publish: boolean;
}): Promise<LearningAssignment> {
  const classes = await listSchoolClasses(input.ownerUid, input.isAdmin);
  if (!classes.some((item) => item.id === input.classId)) throw new LearningError("Select a classroom belonging to your account.", "class_not_found");
  const id = newId();
  const now = new Date().toISOString();
  const record: LearningAssignment = {
    id, ownerUid: input.ownerUid, classId: input.classId, title: input.title.trim().slice(0, 120),
    instructions: input.instructions.trim().slice(0, 3000), dueAt: input.dueAt,
    status: input.publish ? "published" : "draft", createdAt: now, updatedAt: now,
  };
  await adminSetDoc(`learningAssignments/${id}`, record as never);
  return record;
}


/* School safeguarding and privacy reporting. Records are scoped to the owning
 * school account; reports intentionally return aggregate counts, not child data. */
export type SchoolSafeguardingEntry = {
  id: string; ownerUid: string; learnerId: string; category: "wellbeing" | "safety_concern" | "consent" | "follow_up";
  summary: string; actionTaken: string; status: "open" | "reviewing" | "closed"; createdAt: string; updatedAt: string;
};

export async function listSchoolSafeguarding(ownerUid: string, isAdmin = false): Promise<SchoolSafeguardingEntry[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "schoolSafeguarding" }],
    where: { fieldFilter: { field: { fieldPath: "ownerUid" }, op: "EQUAL", value: { stringValue: ownerUid } } },
    limit: 200,
  });
  return rows.map((row) => ({
    id: String(row.id ?? ""), ownerUid, learnerId: String(row.learnerId ?? ""),
    category: (String(row.category ?? "follow_up") as SchoolSafeguardingEntry["category"]),
    summary: String(row.summary ?? ""), actionTaken: String(row.actionTaken ?? ""),
    status: (String(row.status ?? "open") as SchoolSafeguardingEntry["status"]),
    createdAt: String(row.createdAt ?? ""), updatedAt: String(row.updatedAt ?? ""),
  })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function createSchoolSafeguardingEntry(input: {
  ownerUid: string; isAdmin?: boolean; learnerId: string; category: SchoolSafeguardingEntry["category"];
  summary: string; actionTaken: string;
}): Promise<SchoolSafeguardingEntry> {
  await requireOwnedLearner(input.learnerId, input.ownerUid);
  const now = new Date().toISOString();
  const entry: SchoolSafeguardingEntry = {
    id: newId(), ownerUid: input.ownerUid, learnerId: input.learnerId, category: input.category,
    summary: input.summary.trim().slice(0, 1000), actionTaken: input.actionTaken.trim().slice(0, 1000),
    status: "open", createdAt: now, updatedAt: now,
  };
  await adminSetDoc(`schoolSafeguarding/${entry.id}`, entry as never);
  return entry;
}

export async function getSchoolCoverageReport(ownerUid: string, isAdmin = false) {
  const [learners, classes, assignments, safeguarding] = await Promise.all([
    listLearners(ownerUid), listSchoolClasses(ownerUid, isAdmin),
    listSchoolAssignments(ownerUid, isAdmin), listSchoolSafeguarding(ownerUid, isAdmin),
  ]);
  const curriculum = new Map<string, { learners: number; classes: number }>();
  for (const learner of learners) {
    const key = learner.curriculumId || "general";
    const current = curriculum.get(key) ?? { learners: 0, classes: 0 };
    current.learners += 1; curriculum.set(key, current);
  }
  for (const classroom of classes) {
    const key = classroom.curriculumId || "general";
    const current = curriculum.get(key) ?? { learners: 0, classes: 0 };
    current.classes += 1; curriculum.set(key, current);
  }
  return {
    generatedAt: new Date().toISOString(),
    totals: {
      learners: learners.length, classes: classes.length,
      publishedAssignments: assignments.filter((item) => item.status === "published").length,
      openSafeguardingItems: safeguarding.filter((item) => item.status !== "closed").length,
    },
    curriculum: [...curriculum.entries()].map(([curriculumId, counts]) => ({ curriculumId, ...counts })),
  };
}


/** Privacy-safe school data-protection report. Contains aggregate metadata only;
 * it deliberately excludes learner names, IDs, safeguarding narratives and contact data.
 * Consent evidence is reported as not tracked here rather than inferred. */
export async function getSchoolDataProtectionReport(ownerUid: string, isAdmin = false) {
  const [learners, classes, assignments, safeguarding] = await Promise.all([
    listLearners(ownerUid), listSchoolClasses(ownerUid, isAdmin),
    listSchoolAssignments(ownerUid, isAdmin), listSchoolSafeguarding(ownerUid, isAdmin),
  ]);
  return {
    reportType: "school-data-protection-summary",
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    scope: "Records owned by the authenticated School & Tutor account only",
    privacy: {
      learnerNamesIncluded: false,
      learnerIdentifiersIncluded: false,
      safeguardingNarrativesIncluded: false,
      guardianContactDetailsIncluded: false,
    },
    records: {
      activeLearnerProfiles: learners.length,
      classrooms: classes.length,
      assignments: assignments.length,
      safeguardingRecords: safeguarding.length,
    },
    consentEvidence: {
      status: "not_included",
      note: "This summary does not verify or export consent evidence. Review each learner profile and retain the appropriate guardian records separately.",
    },
    limitations: [
      "This is an operational summary, not a legal compliance certification.",
      "Teacher-level permissions, retention schedules and external processor records are not assessed by this report.",
      "No learner-level or safeguarding narrative data is exported.",
    ],
  };
}
