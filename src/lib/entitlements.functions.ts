/**
 * Entitlement lookup for the UI.
 *
 * Returns the caller's live tier per product plus the flat feature list, so any
 * surface can render locks and upgrade prompts from the same table the server
 * enforces. The browser never decides entitlement — this is display data.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getMyEntitlements = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ idToken: z.string().min(20) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const gate = await import("./entitlements.server");
    const user = await admin.verifyIdToken(data.idToken);
    const resolved = await gate.resolveEntitlements(user);
    return {
      isAdmin: resolved.isAdmin,
      business: resolved.business,
      learning: resolved.learning,
      companion: resolved.companion,
      features: resolved.features,
    };
  });
