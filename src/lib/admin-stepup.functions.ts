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
