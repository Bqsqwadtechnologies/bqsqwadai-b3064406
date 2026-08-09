/**
 * Client-callable Life Matters AI server functions.
 *
 * Entitlements come from the existing specialist-product subscription engine
 * (`solutions.server.ts`), so Life Matters has its own product identifier and
 * its own verified subscription — never inherited from General AI, Business,
 * Learning, Loneliness AI or Frontier Lab.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const idToken = z.string().min(20);

async function requireUser(token: string) {
  const admin = await import("./firebase-admin.server");
  try {
    return await admin.verifyIdToken(token);
  } catch {
    throw new Error("Your session expired. Please sign in again.");
  }
}

/** Plan, allowance, frameworks and knowledge-library size for the Life Matters home. */
export const getLifeMattersHome = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: idToken.optional() }).parse(data))
  .handler(async ({ data }) => {
    const engine = await import("./lifematters.server");
    const [config, stats] = await Promise.all([engine.getConfig(), engine.knowledgeStats()]);
    const library = {
      published: stats.byStatus["published"] ?? 0,
      categories: Object.keys(stats.byCategory).length,
    };
    if (!data.idToken) {
      return { signedIn: false as const, entitlement: null, library, enabled: config.enabled };
    }
    const user = await requireUser(data.idToken);
    const solutions = await import("./solutions.server");
    const entitlement = await solutions.getEntitlement(user.uid, "lifematters", user.isAdmin);
    return { signedIn: true as const, entitlement, library, enabled: config.enabled };
  });

/** Feedback on one Life Matters answer. Stored for administrator review only. */
export const sendLifeMattersFeedback = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        rating: z.enum(["helpful", "not_helpful", "needs_improvement"]),
        question: z.string().trim().max(2000).default(""),
        answer: z.string().trim().max(4000).default(""),
        comment: z.string().trim().max(1000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const [engine, guard] = await Promise.all([
      import("./lifematters.server"),
      import("./guard.server"),
    ]);
    await guard.enforceRateLimit("lifematters-feedback", user.uid, 30, 60_000);
    await engine.saveFeedback({
      uid: user.uid,
      email: user.email,
      rating: data.rating,
      question: data.question,
      answer: data.answer,
      ...(data.comment ? { comment: data.comment } : {}),
    });
    return { saved: true as const };
  });
