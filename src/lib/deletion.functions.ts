import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Public endpoint: queues an email-verified account deletion request. */
export const submitDeletionRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        email: z.string().trim().email().max(200),
        reason: z.string().trim().max(2000).optional().default(""),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { getRequestIP, getRequestHeader } = await import("@tanstack/react-start/server");
    const { enforceRateLimit } = await import("./guard.server");
    const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
    await enforceRateLimit("deletion-request", ip, 5, 60 * 60 * 1000);

    const origin = getRequestHeader("origin") ?? "https://bqsqwadai.com";
    const { createDeletionRequest } = await import("./deletion.server");
    const { emailed } = await createDeletionRequest({
      email: data.email,
      reason: data.reason,
      origin,
    });
    return { ok: true as const, emailed };
  });

/** Public endpoint: confirms a deletion request using the emailed token. */
export const confirmDeletionRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        id: z.string().trim().min(8).max(64),
        token: z.string().trim().min(16).max(128),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    const { enforceRateLimit } = await import("./guard.server");
    const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
    await enforceRateLimit("deletion-confirm", ip, 20, 60 * 60 * 1000);

    const { verifyDeletionRequest } = await import("./deletion.server");
    const result = await verifyDeletionRequest(data.id, data.token);
    if (!result.ok) throw new Error("This confirmation link is invalid or has expired.");
    return { ok: true as const };
  });