import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { logAudit } from "@/lib/audit.server";
import { requirePermission } from "@/lib/admin-access.server";
import { type AdminRole } from "@/lib/admin-roles";

export type AppConfig = {
  name: string;
  shortDescription: string;
  fullDescription: string;
  logoUrl: string | null;
  notificationLogoUrl?: string | null;
  faviconUrl: string | null;
  updatedAt: string | null;
};

const DEFAULT_CONFIG: AppConfig = {
  name: "BQ Sqwad AI",
  shortDescription: "Your intelligent personal AI assistant.",
  fullDescription: "BQ Sqwad AI helps you learn, create, communicate and organize your life.",
  logoUrl: null,
  notificationLogoUrl: null,
  faviconUrl: null,
  updatedAt: null,
};

export const getAppConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    await access.requirePermission(data.idToken, "system.manage", await guard.callerIp());

    const doc = await adminGetDoc("config/appConfig");
    return doc ? (doc as AppConfig) : DEFAULT_CONFIG;
  });

export const updateAppConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    idToken: z.string().min(20),
    config: z.object({
      name: z.string().optional(),
      shortDescription: z.string().optional(),
      fullDescription: z.string().optional(),
      logoUrl: z.string().nullable().optional(),
      notificationLogoUrl: z.string().nullable().optional(),
      faviconUrl: z.string().nullable().optional(),
    }),
  }).parse(data))
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const identity = await access.requirePermission(data.idToken, "system.manage", await guard.callerIp());
    const current = (await adminGetDoc("config/appConfig")) as AppConfig || DEFAULT_CONFIG;
    const next = { ...current, ...data.config, updatedAt: new Date().toISOString() };
    await adminSetDoc("config/appConfig", next);

    await logAudit({
      actorUid: identity.uid,
      actorEmail: identity.email,
      action: "admin.app_config_update",
      target: "config/appConfig",
      metadata: { before: current, after: next, summary: "Updated application configuration" },
    });
    return next;
  });
