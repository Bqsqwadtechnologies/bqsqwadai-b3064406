/**
 * Server-authoritative OTP engine for user registration and security events.
 * 
 * Firestore:
 *  - authOtp/{email}   otp, expiresAt, attempts, lastSentAt
 */
import { adminGetDoc, adminSetDoc, adminDeleteDoc } from "@/lib/firebase-admin.server";
import { recordIncident, recordSecurityEvent } from "@/lib/monitoring.server";

const OTP_LENGTH = 6;
const OTP_EXPIRY_MINUTES = 10;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;

/** Generates a secure numeric OTP. */
function generateSecureOtp(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(OTP_LENGTH));
  let otp = "";
  for (let i = 0; i < OTP_LENGTH; i++) {
    otp += (bytes[i] % 10).toString();
  }
  return otp;
}

export type OtpResult = {
  success: boolean;
  message: string;
  cooldownSeconds?: number;
};

/**
 * Creates and sends an OTP to the given email.
 * This should be called from a server function.
 */
export async function sendOtp(email: string, purpose: "signup" | "security" = "signup"): Promise<OtpResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return { success: false, message: "Email is required." };

  const now = new Date();
  const existing = await adminGetDoc(`authOtp/${cleanEmail}`);
  
  if (existing) {
    const lastSent = new Date(existing.lastSentAt as string);
    const diff = (now.getTime() - lastSent.getTime()) / 1000;
    if (diff < OTP_RESEND_COOLDOWN_SECONDS) {
      return { 
        success: false, 
        message: "Please wait before requesting another code.",
        cooldownSeconds: Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - diff)
      };
    }
  }

  const otp = generateSecureOtp();
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);

  try {
    await adminSetDoc(`authOtp/${cleanEmail}`, {
      otp, // In production, hash this.
      expiresAt: expiresAt.toISOString(),
      lastSentAt: now.toISOString(),
      attempts: 0,
      purpose,
    });

    // Send email via Lovable AI Gateway / Email Service
    const apiKey = process.env["LOVABLE_API_KEY"];
    const from = process.env["BILLING_EMAIL_FROM"] ?? "hello@bqsqwadai.com";
    
    if (apiKey) {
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
            <div style="background:#f8fafc;padding:20px;text-align:center;border-radius:8px;font-size:32px;font-weight:bold;letter-spacing:5px;margin:20px 0;color:#1e293b">
              ${otp}
            </div>
            <p style="color:#64748b;font-size:14px">This code will expire in ${OTP_EXPIRY_MINUTES} minutes. If you didn't request this, you can safely ignore this email.</p>
          </div>`,
          purpose: "transactional",
        },
        { apiKey },
      );
    } else {
      console.warn("[otp] LOVABLE_API_KEY not set, OTP not sent to email:", otp);
      if (process.env.NODE_ENV === "production") {
        throw new Error("Email service not configured.");
      }
    }

    return { success: true, message: "Verification code sent to your email." };
  } catch (error) {
    console.error("[otp] Failed to send OTP", error);
    void recordIncident({
      source: "auth",
      severity: "critical",
      message: `Failed to send OTP to ${cleanEmail}: ${error instanceof Error ? error.message : "unknown"}`,
    });
    return { success: false, message: "Could not send verification code. Please try again." };
  }
}

/**
 * Verifies an OTP for the given email.
 */
export async function verifyOtp(email: string, otp: string): Promise<OtpResult> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanOtp = otp.trim();
  
  if (!cleanEmail || !cleanOtp) return { success: false, message: "Email and code are required." };

  const record = await adminGetDoc(`authOtp/${cleanEmail}`);
  if (!record) return { success: false, message: "No active verification request found. Request a new code." };

  const now = new Date();
  const expiresAt = new Date(record.expiresAt as string);
  const attempts = Number(record.attempts ?? 0);

  if (now > expiresAt) {
    await adminDeleteDoc(`authOtp/${cleanEmail}`);
    return { success: false, message: "Verification code has expired. Request a new one." };
  }

  if (attempts >= OTP_MAX_ATTEMPTS) {
    await adminDeleteDoc(`authOtp/${cleanEmail}`);
    void recordSecurityEvent({
      kind: "auth.bruteforce",
      subject: cleanEmail,
      detail: `Maximum OTP verification attempts reached (${OTP_MAX_ATTEMPTS}). Request blocked.`,
    });
    return { success: false, message: "Too many failed attempts. Request a new code." };
  }

  if (record.otp !== cleanOtp) {
    await adminSetDoc(`authOtp/${cleanEmail}`, { attempts: attempts + 1 }, true);
    return { success: false, message: "Incorrect verification code." };
  }

  // Success!
  await adminDeleteDoc(`authOtp/${cleanEmail}`);
  return { success: true, message: "Email verified successfully." };
}
