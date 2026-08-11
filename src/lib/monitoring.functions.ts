import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/* Reports from the browser: throttled per client so this cannot be abused. */
export const reportClientError = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        message: z.string().trim().min(3).max(600),
        route: z.string().trim().max(200).optional(),
        kind: z.enum(["frontend", "device", "notifications"]).default("frontend"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { enforceRateLimit } = await import("./guard.server");
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const ip = getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for") ?? null;
    try {
      await enforceRateLimit("client-error", ip ?? "anonymous", 20, 60_000);
    } catch {
      return { recorded: false };
    }
    const { recordIncident } = await import("./monitoring.server");
    await recordIncident({
      source: data.kind,
      message: data.message,
      severity: "error",
      ...(data.route ? { context: { route: data.route } } : {}),
      ip,
    });
    return { recorded: true };
  });

/** Registers this device for background push (admin alerts and job updates). */
export const registerDeviceForPush = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        token: z.string().trim().min(20).max(400),
        platform: z.string().trim().max(40).default("web"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("./firebase-admin.server");
    const user = await verifyIdToken(data.idToken);
    const { registerPushToken } = await import("./push.server");
    await registerPushToken({
      token: data.token,
      uid: user.uid,
      email: user.email,
      platform: data.platform,
      admin: user.isAdmin,
    });
    return { registered: true, admin: user.isAdmin };
  });

const tokenOnly = z.object({ idToken: z.string().min(20) });

async function requireAdmin(idToken: string) {
  const { verifyIdToken } = await import("./firebase-admin.server");
  const user = await verifyIdToken(idToken);
  if (!user.isAdmin) {
    const { recordSecurityEvent } = await import("./monitoring.server");
    await recordSecurityEvent({
      kind: "admin.denied",
      subject: user.email ?? user.uid,
      detail: "A non-admin account called the monitoring console.",
    });
    throw new Error("Forbidden: administrator access required");
  }
  return user;
}

export const getMonitoringFeed = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { listIncidents, listSecurityEvents } = await import("./monitoring.server");
    const [incidents, security] = await Promise.all([listIncidents(120), listSecurityEvents(120)]);
    return {
      incidents,
      security,
      criticalOpen: incidents.filter((i) => i.severity === "critical" && !i.resolved).length,
    };
  });

export const resolveIncidentEntry = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), id: z.string().trim().min(3).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { resolveIncident } = await import("./monitoring.server");
    await resolveIncident(data.id);
    return { resolved: true };
  });

/** Sends a real test alert so the admin can see exactly which channels work. */
export const sendTestAdminAlert = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const user = await requireAdmin(data.idToken);
    const { alertAdmin } = await import("./monitoring.server");
    const delivery = await alertAdmin({
      title: "Alert channel test",
      summary: `Test alert requested by ${user.email ?? user.uid}.`,
      lines: ["This is a delivery test of the in-app, email and push alert channels."],
      key: `test:${Date.now()}`,
      severity: "critical",
    });
    return delivery;
  });
