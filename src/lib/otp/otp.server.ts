/**
 * Server-authoritative OTP engine for registration and admin step-up.
 *
 * OTPs are stored only as a keyed HMAC digest. The Firestore updateTime
 * precondition makes resend throttling, attempt counting and single-use
 * consumption atomic across concurrent server instances.
 */
import { adminUpdateAtomic, adminDeleteDoc } from "@/lib/firebase-admin.server";
import { recordIncident, recordSecurityEvent } from "@/lib/monitoring.server";

const OTP_LENGTH = 6;
const OTP_EXPIRY_MINUTES = 10;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;

function generateSecureOtp(): string {
  // Rejection sampling avoids the modulo bias of byte % 10.
  const limit = Math.floor(0x1_0000_0000 / 10) * 10;
  let value = new Uint32Array(1);
  let digits = "";
  while (digits.length < OTP_LENGTH) {
    crypto.getRandomValues(value);
    const n = value[0]!;
    if (n < limit) digits += String(n % 10);
  }
  return digits;
}

async function otpDigest(email: string, purpose: "signup" | "security", otp: string): Promise<string> {
  // A server-only pepper derived from the existing Firebase service-account
  // secret keeps a stolen Firestore dump from being used to enumerate 6-digit
  // codes. The credential itself is never written to Firestore or logs.
  const pepper = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!pepper) throw new Error("OTP signing secret is not configured.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const message = new TextEncoder().encode(`bq-sqwad-ai:otp:v1:${email}:${purpose}:${otp}`);
  const signature = await crypto.subtle.sign("HMAC", key, message);
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function otpPath(email: string, purpose: "signup" | "security"): string {
  // Signup and admin step-up codes must have independent lifetimes and throttles.
  if (!/^[^/\\\\]{3,254}$/.test(email)) throw new Error("Invalid email address.");
  return `authOtp/${encodeURIComponent(email)}_${purpose}`;
}

export type OtpResult = {
  success: boolean;
  message: string;
  cooldownSeconds?: number;
};

/** Creates and emails a short-lived OTP. A resend invalidates the prior code. */
export async function sendOtp(email: string, purpose: "signup" | "security" = "signup"): Promise<OtpResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || cleanEmail.length > 254 || !cleanEmail.includes("@")) {
    return { success: false, message: "A valid email address is required." };
  }

  const now = Date.now();
  const otp = generateSecureOtp();
  const digest = await otpDigest(cleanEmail, purpose, otp);
  const path = otpPath(cleanEmail, purpose);
  const expiresAt = new Date(now + OTP_EXPIRY_MINUTES * 60_000).toISOString();

  try {
    // Remove legacy plaintext records from the old shared email-only document path.
    await adminDeleteDoc(`authOtp/${cleanEmail}`).catch(() => undefined);
    const sendAllowed = await adminUpdateAtomic(path, (current) => {
      const lastSent = Date.parse(String(current?.lastSentAt ?? ""));
      const elapsed = Number.isFinite(lastSent) ? (now - lastSent) / 1000 : Infinity;
      if (elapsed < OTP_RESEND_COOLDOWN_SECONDS) {
        return {
          patch: {},
          result: { allowed: false, cooldown: Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsed) },
        };
      }
      return {
        patch: {
          otpHash: digest,
          purpose,
          expiresAt,
          lastSentAt: new Date(now).toISOString(),
          attempts: 0,
          consumedAt: "",
        },
        result: { allowed: true, cooldown: 0 },
      };
    });

    if (!sendAllowed.allowed) {
      return {
        success: false,
        message: "Please wait before requesting another code.",
        cooldownSeconds: sendAllowed.cooldown,
      };
    }

    const apiKey = process.env["LOVABLE_API_KEY"];
    const from = process.env["BILLING_EMAIL_FROM"] ?? "hello@bqsqwadai.com";
    if (!apiKey) {
      await adminUpdateAtomic(path, (current) => ({
        patch: current?.otpHash === digest ? { consumedAt: new Date().toISOString() } : {},
        result: null,
      }));
      throw new Error("Email service is not configured.");
    }

    const { sendLovableEmail } = await import("@lovable.dev/email-js");
    await sendLovableEmail(
      {
        to: cleanEmail,
        from,
        subject: purpose === "signup" ? "Verify your BQ Sqwad AI account" : "Security Verification Code",
        text: `Your BQ Sqwad AI verification code is: ${otp}\n\nThis code expires in ${OTP_EXPIRY_MINUTES} minutes.`,
        html: `<div style="font-family:sans-serif;padding:20px;max-width:500px;border:1px solid #eee;border-radius:10px">
          <h2 style="color:#3B82F6;margin-top:0">Verification Code</h2>
          <p>Use the code below to complete your BQ Sqwad AI ${purpose === "signup" ? "registration" : "verification"}.</p>
          <div style="background:#f8fafc;padding:20px;text-align:center;border-radius:8px;font-size:32px;font-weight:bold;letter-spacing:5px;margin:20px 0;color:#1e293b">${otp}</div>
          <p style="color:#64748b;font-size:14px">This code expires in ${OTP_EXPIRY_MINUTES} minutes. If you did not request it, ignore this email.</p>
        </div>`,
        purpose: "transactional",
      },
      { apiKey },
    );
    return { success: true, message: "Verification code sent to your email." };
  } catch (error) {
    await adminUpdateAtomic(path, (current) => ({
      patch: current?.otpHash === digest ? { consumedAt: new Date().toISOString() } : {},
      result: null,
    })).catch(() => undefined);
    console.error("[otp] Failed to send verification email.");
    void recordIncident({
      source: "auth",
      severity: "critical",
      message: `Failed to send an OTP for purpose ${purpose}.`,
    });
    return { success: false, message: "Could not send verification code. Please try again." };
  }
}

/** Atomically verifies, counts failures and consumes the OTP exactly once. */
export async function verifyOtp(
  email: string,
  otp: string,
  expectedPurpose: "signup" | "security",
): Promise<OtpResult> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanOtp = otp.trim();
  if (!cleanEmail || !/^\d{6}$/.test(cleanOtp)) {
    return { success: false, message: "Email and a valid six-digit code are required." };
  }

  const digest = await otpDigest(cleanEmail, expectedPurpose, cleanOtp);
  const path = otpPath(cleanEmail, expectedPurpose);
  const now = Date.now();

  try {
    const result = await adminUpdateAtomic(path, (record) => {
      if (!record || record.purpose !== expectedPurpose || record.consumedAt) {
        return { patch: {}, result: "missing" as const };
      }
      const expiry = Date.parse(String(record.expiresAt ?? ""));
      if (!Number.isFinite(expiry) || expiry <= now) {
        return { patch: { consumedAt: new Date(now).toISOString() }, result: "expired" as const };
      }
      const attempts = Math.max(0, Number(record.attempts) || 0);
      if (attempts >= OTP_MAX_ATTEMPTS) {
        return { patch: { consumedAt: new Date(now).toISOString() }, result: "locked" as const };
      }
      if (!constantTimeEqual(String(record.otpHash ?? ""), digest)) {
        const nextAttempts = attempts + 1;
        return {
          patch: {
            attempts: nextAttempts,
            ...(nextAttempts >= OTP_MAX_ATTEMPTS ? { consumedAt: new Date(now).toISOString() } : {}),
          },
          result: nextAttempts >= OTP_MAX_ATTEMPTS ? "locked" as const : "incorrect" as const,
        };
      }
      return {
        patch: { consumedAt: new Date(now).toISOString() },
        result: "verified" as const,
      };
    });

    if (result === "verified") return { success: true, message: "Verification completed successfully." };
    if (result === "incorrect") return { success: false, message: "Incorrect verification code." };
    if (result === "locked") {
      void recordSecurityEvent({
        kind: "auth.bruteforce",
        subject: cleanEmail,
        detail: `OTP attempt limit reached for ${expectedPurpose} verification.`,
      });
      return { success: false, message: "Too many incorrect attempts. Request a new code later." };
    }
    if (result === "expired") return { success: false, message: "Verification code has expired. Request a new one." };
    return { success: false, message: "No active verification code found. Request a new one." };
  } catch {
    // Fail closed: never grant verification if Firestore's atomic operation fails.
    return { success: false, message: "Verification is temporarily unavailable. Please try again." };
  }
}
