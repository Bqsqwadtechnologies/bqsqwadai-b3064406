import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function owner(idToken: string, route: string) {
  const admin = await import("./firebase-admin.server");
  const business = await import("./business.server");
  const user = await admin.verifyIdToken(idToken);
  await business.requireBusinessAccess(user, route, null);
  return user;
}

const flowSchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(2).max(80),
  provider: z.enum(["custom", "dojah", "smile_id", "youverify", "prembly", "ninja"]).default("custom"),
  description: z.string().trim().max(300).default(""),
  fields: z.array(z.object({
    key: z.string().trim().min(1).max(40).regex(/^[a-z0-9_]+$/i),
    label: z.string().trim().min(1).max(80),
    required: z.boolean(),
  }).refine((field) => !/(otp|one.?time|bvn|nin|password|passcode|pin|cvv|cvc|card.?number|biometric|face.?data|identity.?document)/i.test(field.key + " " + field.label), "Sensitive identity details must be entered on the official verification provider, not collected in chat.")).max(20),
  officialLink: z.string().trim().max(400).default(""),
  verificationStep: z.enum(["phone_ownership", "bvn_nin", "document", "face"]).default("document"),
  enabled: z.boolean(),
});

export const getBusinessServices = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: z.string().min(10) }).parse(d))
  .handler(async ({ data }) => {
    const user = await owner(data.idToken, "/business/services");
    const s = await import("./business-services.server");
    const [config, requests] = await Promise.all([s.getServiceConfig(user.uid), s.listServiceRequests(user.uid)]);
    return { config, requests };
  });

export const saveBusinessServices = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    idToken: z.string().min(10),
    enabled: z.boolean(),
    menuIntro: z.string().trim().max(300).default(""),
    flows: z.array(flowSchema).max(30),
  }).parse(d))
  .handler(async ({ data }) => {
    const user = await owner(data.idToken, "/business/services/save");
    const s = await import("./business-services.server");
    return s.saveServiceConfig(user.uid, { enabled: data.enabled, menuIntro: data.menuIntro, flows: data.flows });
  });

export const updateBusinessRequest = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    idToken: z.string().min(10),
    id: z.string().min(1).max(80),
    status: z.enum(["submitted", "in_review", "awaiting_customer", "completed", "rejected"]),
    note: z.string().trim().max(500).default(""),
  }).parse(d))
  .handler(async ({ data }) => {
    const user = await owner(data.idToken, "/business/services/request");
    const s = await import("./business-services.server");
    return s.updateServiceRequest(user.uid, data.id, data.status, data.note, user.email ?? user.uid);
  });


/** Public one-use handoff verifier. It returns only the allowed step and the configured official URL. */
export const verifyBusinessVerificationLink = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(20).max(4096) }).parse(d))
  .handler(async ({ data }) => {
    const s = await import("./business-services.server");
    try {
      return await s.verifyBusinessVerificationToken(data.token);
    } catch {
      throw new Error("This verification link is invalid, expired, or already used. Request a new link from the business.");
    }
  });
