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
export async function recordStepUp(uid: string, method: "passkey" | "email_code"): Promise<void> {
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
  windowMinutes: number;
};

/** What verification methods this admin can actually complete right now. */
export async function stepUpStatus(identity: AdminIdentity): Promise<StepUpStatus> {
  const passkeyAvailable = await hasAdminPasskeys(identity.uid).catch(() => false);
  return {
    email: identity.email,
    passkeyAvailable,
    emailCodeAvailable: identity.email.includes("@"),
    windowMinutes: STEP_UP_WINDOW_MINUTES,
  };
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
  const result = await verifyOtp(identity.email, code);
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
