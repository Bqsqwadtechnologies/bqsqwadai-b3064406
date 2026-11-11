/**
 * Admin step-up ("Verify Admin") verification.
 *
 * Sensitive admin actions require a fresh second factor. Passkey/biometric
 * verification is the preferred method, but it is not always available (no
 * registered passkey, an unsupported browser, a borrowed device). This module
 * adds a server-authoritative email one-time-code fallback so an authorised
 * admin always has a way to complete verification, while the action itself is
 * still gated server-side by `requirePermission` -> `hasRecentStepUp`.
 *
 * Firestore:
 *  - adminSessions/{uid}   lastStepUpAt, lastStepUpMethod
 *  - authOtp/{email}       handled by the shared OTP engine
 */
import { resolveAdmin, auditLog, type AdminIdentity } from "./admin-access.server";
import { adminSetDoc } from "./firebase-admin.server";
import { hasAdminPasskeys } from "./webauthn.server";
import { sendOtp, verifyOtp } from "./otp/otp.server";

export const STEP_UP_WINDOW_MINUTES = 5;

/** Resolve the caller as an admin without triggering a step-up requirement. */
export async function stepUpIdentity(idToken: string, ip: string | null): Promise<AdminIdentity> {
  return resolveAdmin(idToken, ip);
}

/** Persist a successful step-up for the current admin session. */
export async function recordStepUp(uid: string, method: "passkey" | "email_code" | "security_question"): Promise<void> {
  await adminSetDoc(
    `adminSessions/${uid}`,
    { lastStepUpAt: new Date().toISOString(), lastStepUpMethod: method },
    true,
  );
}

export type StepUpStatus = {
  email: string;
  passkeyAvailable: boolean;
  emailCodeAvailable: boolean;
  questionAvailable: boolean;
  questionCount: number;
  windowMinutes: number;
};

/** What verification methods this admin can actually complete right now. */
export async function stepUpStatus(identity: AdminIdentity): Promise<StepUpStatus> {
  const passkeyAvailable = await hasAdminPasskeys(identity.uid).catch(() => false);
  const questions = await listSecurityQuestions(identity.uid).catch(() => []);
  return {
    email: identity.email,
    passkeyAvailable,
    emailCodeAvailable: identity.email.includes("@"),
    questionAvailable: questions.length > 0,
    questionCount: questions.length,
    windowMinutes: STEP_UP_WINDOW_MINUTES,
  };
}

/* ------------------------ Admin security questions ----------------------- */

/**
 * Admin-authored security questions. The admin writes both the question and
 * the answer; the answer is never stored in clear text — only a salted
 * SHA-256 digest of the normalised answer, so it cannot be read back from the
 * database by anyone, including other admins.
 */
export type SecurityQuestion = { id: string; question: string; createdAt: string };

const QUESTION_MAX_FAILURES = 5;
const QUESTION_LOCK_MINUTES = 15;

function normaliseAnswer(answer: string): string {
  return answer.trim().toLowerCase().replace(/\s+/g, " ");
}

async function digestAnswer(salt: string, answer: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${normaliseAnswer(answer)}`);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

type StoredQuestion = SecurityQuestion & { salt: string; hash: string };

async function questionDoc(uid: string) {
  const { adminGetDoc } = await import("./firebase-admin.server");
  const doc = await adminGetDoc(`adminSecurityQuestions/${uid}`);
  return {
    questions: Array.isArray(doc?.questions) ? (doc!.questions as StoredQuestion[]) : [],
    failedAttempts: Number(doc?.failedAttempts ?? 0),
    lockedUntil: typeof doc?.lockedUntil === "string" ? doc!.lockedUntil : null,
  };
}

async function writeQuestionDoc(
  uid: string,
  next: { questions: StoredQuestion[]; failedAttempts: number; lockedUntil: string | null },
) {
  await adminSetDoc(`adminSecurityQuestions/${uid}`, {
    uid,
    questions: next.questions,
    failedAttempts: next.failedAttempts,
    lockedUntil: next.lockedUntil,
    updatedAt: new Date().toISOString(),
  });
}

/** Questions only — answers/digests are never returned to the browser. */
export async function listSecurityQuestions(uid: string): Promise<SecurityQuestion[]> {
  const doc = await questionDoc(uid);
  return doc.questions.map((q) => ({ id: q.id, question: q.question, createdAt: q.createdAt }));
}

/** Create or replace one of the admin's own security questions. */
export async function saveSecurityQuestion(
  identity: AdminIdentity,
  input: { id?: string; question: string; answer: string },
  ip: string | null,
): Promise<SecurityQuestion[]> {
  const question = input.question.trim();
  const answer = normaliseAnswer(input.answer);
  if (question.length < 8) throw new Error("Write a question of at least 8 characters.");
  if (answer.length < 3) throw new Error("The answer must be at least 3 characters.");

  const doc = await questionDoc(identity.uid);
  const salt = crypto.randomUUID().replace(/-/g, "");
  const entry: StoredQuestion = {
    id: input.id?.trim() || crypto.randomUUID(),
    question,
    createdAt: new Date().toISOString(),
    salt,
    hash: await digestAnswer(salt, answer),
  };

  const questions = doc.questions.filter((q) => q.id !== entry.id);
  questions.push(entry);
  if (questions.length > 10) throw new Error("You can keep at most 10 security questions.");
  await writeQuestionDoc(identity.uid, { questions, failedAttempts: 0, lockedUntil: null });

  await auditLog({
    actorUid: identity.uid,
    actorEmail: identity.email,
    role: identity.role,
    action: "access.security_question_saved",
    target: entry.id,
    summary: `Security question saved: "${question}" (answer stored as a salted digest).`,
    ip,
    severity: "info",
  }).catch(() => undefined);

  return questions.map((q) => ({ id: q.id, question: q.question, createdAt: q.createdAt }));
}

export async function deleteSecurityQuestion(
  identity: AdminIdentity,
  id: string,
  ip: string | null,
): Promise<SecurityQuestion[]> {
  const doc = await questionDoc(identity.uid);
  const questions = doc.questions.filter((q) => q.id !== id);
  await writeQuestionDoc(identity.uid, {
    questions,
    failedAttempts: doc.failedAttempts,
    lockedUntil: doc.lockedUntil,
  });
  await auditLog({
    actorUid: identity.uid,
    actorEmail: identity.email,
    role: identity.role,
    action: "access.security_question_removed",
    target: id,
    summary: "A security question was removed.",
    ip,
    severity: "info",
  }).catch(() => undefined);
  return questions.map((q) => ({ id: q.id, question: q.question, createdAt: q.createdAt }));
}

/** Pick a random question for the current verification prompt. */
export async function pickSecurityQuestion(
  uid: string,
): Promise<{ id: string; question: string } | { lockedUntil: string }> {
  const doc = await questionDoc(uid);
  if (doc.lockedUntil && Date.parse(doc.lockedUntil) > Date.now()) {
    return { lockedUntil: doc.lockedUntil };
  }
  if (doc.questions.length === 0) throw new Error("No security question has been set up yet.");
  const picked = doc.questions[Math.floor(Math.random() * doc.questions.length)]!;
  return { id: picked.id, question: picked.question };
}

/** Verify an answer and, on success, open the short step-up window. */
export async function verifySecurityAnswer(
  identity: AdminIdentity,
  input: { id: string; answer: string },
  ip: string | null,
): Promise<{ verified: boolean; message: string }> {
  const doc = await questionDoc(identity.uid);
  if (doc.lockedUntil && Date.parse(doc.lockedUntil) > Date.now()) {
    return {
      verified: false,
      message: `Too many wrong answers. Try again after ${new Date(doc.lockedUntil).toLocaleTimeString()}.`,
    };
  }

  const entry = doc.questions.find((q) => q.id === input.id);
  if (!entry) return { verified: false, message: "That security question no longer exists." };

  const supplied = await digestAnswer(entry.salt, input.answer);
  if (supplied !== entry.hash) {
    const failedAttempts = doc.failedAttempts + 1;
    const locked =
      failedAttempts >= QUESTION_MAX_FAILURES
        ? new Date(Date.now() + QUESTION_LOCK_MINUTES * 60_000).toISOString()
        : null;
    await writeQuestionDoc(identity.uid, {
      questions: doc.questions,
      failedAttempts: locked ? 0 : failedAttempts,
      lockedUntil: locked,
    });
    await auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "access.stepup_failed",
      target: "security-question",
      summary: `Incorrect security answer (attempt ${failedAttempts}/${QUESTION_MAX_FAILURES}).`,
      ip,
      severity: "alert",
    }).catch(() => undefined);
    return {
      verified: false,
      message: locked
        ? `Incorrect. Security questions are locked for ${QUESTION_LOCK_MINUTES} minutes.`
        : `Incorrect answer. ${QUESTION_MAX_FAILURES - failedAttempts} attempts left.`,
    };
  }

  await writeQuestionDoc(identity.uid, {
    questions: doc.questions,
    failedAttempts: 0,
    lockedUntil: null,
  });
  await recordStepUp(identity.uid, "security_question");
  await auditLog({
    actorUid: identity.uid,
    actorEmail: identity.email,
    role: identity.role,
    action: "access.stepup_verified",
    target: "security-question",
    summary: `Step-up verified with a security question. Valid for ${STEP_UP_WINDOW_MINUTES} minutes.`,
    ip,
    severity: "info",
  }).catch(() => undefined);

  return { verified: true, message: "Identity verified." };
}


/** Send a one-time verification code to the admin's own verified email. */
export async function sendStepUpCode(identity: AdminIdentity, ip: string | null) {
  if (!identity.email.includes("@")) {
    return { success: false, message: "Your admin account has no verified email address." };
  }
  const result = await sendOtp(identity.email, "security");
  if (result.success) {
    await auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "access.stepup_code_sent",
      target: "step-up",
      summary: "A step-up verification code was sent to the admin's own account email.",
      ip,
      severity: "info",
    }).catch(() => undefined);
  }
  return result;
}

/** Verify an emailed one-time code and, on success, open the step-up window. */
export async function verifyStepUpCode(identity: AdminIdentity, code: string, ip: string | null) {
  const result = await verifyOtp(identity.email, code, "security");
  if (!result.success) {
    await auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "access.stepup_failed",
      target: "step-up",
      summary: `Step-up verification failed: ${result.message}`,
      ip,
      severity: "alert",
    }).catch(() => undefined);
    return { verified: false, message: result.message };
  }

  await recordStepUp(identity.uid, "email_code");
  await auditLog({
    actorUid: identity.uid,
    actorEmail: identity.email,
    role: identity.role,
    action: "access.stepup_verified",
    target: "step-up",
    summary: `Step-up verified with an email code. Valid for ${STEP_UP_WINDOW_MINUTES} minutes.`,
    ip,
    severity: "info",
  }).catch(() => undefined);

  return { verified: true, message: "Identity verified." };
}
