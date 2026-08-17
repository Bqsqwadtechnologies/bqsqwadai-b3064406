import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getAdminSecurityStatus = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const identity = await access.resolveAdmin(data.idToken, await guard.callerIp());
    
    const security = await access.getAdminSecurity();
    const account = await access.getAdminAccount(identity.uid);

    // Calculate a basic security score
    let score = 70; // Base score
    const issues: string[] = [];

    if (account?.mfaEnrolled) score += 15;
    else issues.push("Account is not protected by MFA. Enroll a passkey to secure your access.");

    if (security.lockdownEnabled) score += 5;
    if (security.superAdminIpAllowlist.length > 0) score += 10;
    else if (identity.role === "super_admin") issues.push("No IP allow-list configured for Super Admin.");

    return {
      status: score > 90 ? "Excellent" : score > 70 ? "Warning" : "Critical",
      score,
      issues,
      lockdown: security.lockdownEnabled,
      maintenance: security.maintenanceModeEnabled,
      mfaEnabled: account?.mfaEnrolled || false,
      mfaEnrolledAt: account?.grantedAt, // approximate
    };
  });

export const adminToggleLockdown = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ idToken: z.string().min(20), enabled: z.boolean() }).parse(data))
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const identity = await access.requirePermission(data.idToken, "system.lockdown", await guard.callerIp());
    
    const security = await access.getAdminSecurity();
    await access.saveAdminSecurity({
      ...security,
      lockdownEnabled: data.enabled,
    });
    
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: data.enabled ? "system.lockdown.activate" : "system.lockdown.deactivate",
      target: "config/adminSecurity",
      summary: `${data.enabled ? "Activated" : "Deactivated"} Emergency Lockdown`,
      ip: identity.ip,
      severity: "alert",
    });
    
    return { ok: true };
  });

export const adminToggleMaintenance = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ idToken: z.string().min(20), enabled: z.boolean() }).parse(data))
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const identity = await access.requirePermission(data.idToken, "system.maintenance", await guard.callerIp());
    
    const security = await access.getAdminSecurity();
    await access.saveAdminSecurity({
      ...security,
      maintenanceModeEnabled: data.enabled,
    });
    
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: data.enabled ? "system.maintenance.activate" : "system.maintenance.deactivate",
      target: "config/adminSecurity",
      summary: `${data.enabled ? "Enabled" : "Disabled"} Maintenance Mode`,
      ip: identity.ip,
      severity: "sensitive",
    });
    
    return { ok: true };
  });
