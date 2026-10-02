import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

/** Which verification methods the signed-in admin can complete. */
export const adminStepUpStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const ip = await guard.callerIp();
    const identity = await stepup.stepUpIdentity(data.idToken, ip);
    return stepup.stepUpStatus(identity);
  });

/** Send a one-time code to the admin's own account email. */
export const adminSendStepUpCode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const ip = await guard.callerIp();
    const identity = await stepup.stepUpIdentity(data.idToken, ip);
    return stepup.sendStepUpCode(identity, ip);
  });

/** Verify the emailed one-time code and open the short step-up window. */
export const adminVerifyStepUpCode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), code: z.string().min(6).max(6) }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const ip = await guard.callerIp();
    const identity = await stepup.stepUpIdentity(data.idToken, ip);
    return stepup.verifyStepUpCode(identity, data.code, ip);
  });

/** Passkey step-up bound to the caller's own verified admin session. */
export const adminPasskeyStepUpOptions = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const webauthn = await import("./webauthn.server");
    const identity = await stepup.stepUpIdentity(data.idToken, await guard.callerIp());
    return webauthn.generatePasskeyLoginOptions(identity.uid);
  });

export const adminVerifyPasskeyStepUp = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), authentication: z.any() }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const webauthn = await import("./webauthn.server");
    const ip = await guard.callerIp();
    const identity = await stepup.stepUpIdentity(data.idToken, ip);
    const result = await webauthn.verifyPasskeyLogin(identity.uid, data.authentication as never);
    if (result.verified) await stepup.recordStepUp(identity.uid, "passkey");
    return { verified: result.verified, message: result.verified ? "Identity verified." : "Passkey verification failed." };
  });

/* ------------------- Admin-authored security questions ------------------- */

export const adminListSecurityQuestions = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const identity = await stepup.stepUpIdentity(data.idToken, await guard.callerIp());
    return stepup.listSecurityQuestions(identity.uid);
  });

export const adminSaveSecurityQuestion = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        id: z.string().max(64).optional(),
        question: z.string().trim().min(8).max(200),
        answer: z.string().trim().min(3).max(200),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const ip = await guard.callerIp();
    const identity = await stepup.stepUpIdentity(data.idToken, ip);
    return stepup.saveSecurityQuestion(
      identity,
      { id: data.id, question: data.question, answer: data.answer },
      ip,
    );
  });

export const adminDeleteSecurityQuestion = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), id: z.string().min(1).max(64) }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const ip = await guard.callerIp();
    const identity = await stepup.stepUpIdentity(data.idToken, ip);
    return stepup.deleteSecurityQuestion(identity, data.id, ip);
  });

/** The question the admin must answer for the current sensitive action. */
export const adminStepUpQuestion = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const identity = await stepup.stepUpIdentity(data.idToken, await guard.callerIp());
    return stepup.pickSecurityQuestion(identity.uid);
  });

export const adminVerifyStepUpAnswer = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        id: z.string().min(1).max(64),
        answer: z.string().trim().min(1).max(200),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const stepup = await import("./admin-stepup.server");
    const ip = await guard.callerIp();
    const identity = await stepup.stepUpIdentity(data.idToken, ip);
    return stepup.verifySecurityAnswer(identity, { id: data.id, answer: data.answer }, ip);
  });

/* ---------------- Authenticator app (Google Authenticator etc.) ---------------- */
async function totpCaller(idToken: string) {
  const guard = await import("./learning-guard.server");
  const stepup = await import("./admin-stepup.server");
  const ip = await guard.callerIp();
  return { identity: await stepup.stepUpIdentity(idToken, ip), ip };
}
async function totpAudit(identity: { uid: string; email: string; role: never }, ip: string | null, action: string, summary: string) {
  const a = await import("./admin-access.server");
  await a.auditLog({ actorUid: identity.uid, actorEmail: identity.email, role: identity.role, action, target: identity.uid, summary, ip, severity: "sensitive" });
}

export const adminTotpStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { identity } = await totpCaller(data.idToken);
    return (await import("./admin-totp.server")).totpStatus(identity.uid);
  });

export const adminTotpBegin = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { identity } = await totpCaller(data.idToken);
    return (await import("./admin-totp.server")).beginTotp(identity.uid, identity.email);
  });

export const adminTotpConfirm = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20), code: z.string().regex(/^\d{6}$/) }).parse(data))
  .handler(async ({ data }) => {
    const { identity, ip } = await totpCaller(data.idToken);
    const r = await (await import("./admin-totp.server")).confirmTotp(identity.uid, data.code);
    await totpAudit(identity as never, ip, "admin.mfa.totp.enabled", "Authenticator app MFA enabled");
    return r;
  });

export const adminTotpRemove = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20), code: z.string().regex(/^\d{6}$/) }).parse(data))
  .handler(async ({ data }) => {
    const { identity, ip } = await totpCaller(data.idToken);
    const { hasAdminPasskeys } = await import("./webauthn.server");
    const r = await (await import("./admin-totp.server")).removeTotp(identity.uid, data.code, await hasAdminPasskeys(identity.uid).catch(() => false));
    await totpAudit(identity as never, ip, "admin.mfa.totp.removed", "Authenticator app MFA removed");
    return r;
  });

/** Step-up with an authenticator code: opens the same 5-minute window as a passkey. */
export const adminTotpStepUp = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20), code: z.string().regex(/^\d{6}$/) }).parse(data))
  .handler(async ({ data }) => {
    const { identity } = await totpCaller(data.idToken);
    const ok = await (await import("./admin-totp.server")).verifyTotp(identity.uid, data.code);
    if (!ok) throw new Error("That authenticator code is not correct or was already used.");
    await (await import("./admin-stepup.server")).recordStepUp(identity.uid, "authenticator" as never);
    return { verified: true as const };
  });
