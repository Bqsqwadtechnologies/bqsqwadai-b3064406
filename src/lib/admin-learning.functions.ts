/**
 * Admin server functions for roles, audit, approvals, Learning and safety.
 * Every handler passes through `requirePermission`, which enforces the role
 * catalogue, MFA, session age, Super Admin IP allow-list and audit logging.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

/* ------------------------------- Roles ---------------------------------- */

export const adminListRoles = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "admins.manage",
      await guard.callerIp(),
    );
    const [admins, security, approvals] = await Promise.all([
      access.listAdminAccounts(),
      access.getAdminSecurity(true),
      access.listApprovals(50),
    ]);
    return {
      identity: { role: identity.role, email: identity.email, isOwner: identity.isOwner },
      admins,
      security,
      approvals,
    };
  });

export const adminGrantRole = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        uid: z.string().trim().min(6).max(128),
        email: z.string().trim().email().max(160),
        role: z.enum([
          "super_admin",
          "platform_admin",
          "finance_admin",
          "support_admin",
          "content_admin",
        ]),
        note: z.string().trim().max(300).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "admins.manage",
      await guard.callerIp(),
    );
    return access.grantAdminRole({
      identity,
      uid: data.uid,
      email: data.email,
      role: data.role,
      ...(data.note ? { note: data.note } : {}),
    });
  });

export const adminRevokeRole = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        uid: z.string().trim().min(6).max(128),
        approvalId: z.string().trim().max(128).optional(),
        reason: z.string().trim().max(300).default("Access no longer required"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "admins.manage",
      await guard.callerIp(),
    );
    if (!data.approvalId && access.needsSecondApproval("access.revoke")) {
      const request = await access.requestApproval({
        identity,
        action: "access.revoke",
        target: data.uid,
        reason: data.reason,
        payload: { uid: data.uid },
      });
      return { pendingApprovalId: request.id, revoked: false };
    }
    await access.revokeAdmin({
      identity,
      uid: data.uid,
      ...(data.approvalId ? { approvalId: data.approvalId } : {}),
    });
    return { pendingApprovalId: null, revoked: true };
  });

export const adminReviewAccess = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), uid: z.string().trim().min(6).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "admins.manage",
      await guard.callerIp(),
    );
    await access.markAdminReviewed({ identity, uid: data.uid });
    return { ok: true };
  });

export const adminSaveSecurity = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        requireMfa: z.boolean(),
        sessionMinutes: z.number().int().min(15).max(1440),
        superAdminIpAllowlist: z.array(z.string().trim().max(60)).max(50).default([]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "admins.manage",
      await guard.callerIp(),
    );
    const before = await access.getAdminSecurity(true);
    const saved = await access.saveAdminSecurity({
      requireMfa: data.requireMfa,
      sessionMinutes: data.sessionMinutes,
      superAdminIpAllowlist: data.superAdminIpAllowlist.filter(Boolean),
    });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "security.config",
      target: "config/adminSecurity",
      summary: "Updated admin security configuration",
      before,
      after: saved,
      ip: identity.ip,
      severity: "sensitive",
    });
    return saved;
  });

export const adminDecideApproval = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        id: z.string().trim().min(1).max(128),
        approve: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "admins.manage",
      await guard.callerIp(),
    );
    await access.decideApproval({ identity, id: data.id, approve: data.approve });
    return { ok: true };
  });

/* ------------------------------- Audit ---------------------------------- */

export const adminListAudit = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        search: z.string().trim().max(120).optional(),
        limit: z.number().int().min(20).max(500).default(200),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    await access.requirePermission(data.idToken, "audit.read", await guard.callerIp());
    const [entries, alerts] = await Promise.all([
      access.listAudit({ limit: data.limit, ...(data.search ? { search: data.search } : {}) }),
      access.listAlerts(50),
    ]);
    return { entries, alerts };
  });

export const adminAcknowledgeAlert = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), id: z.string().trim().min(1).max(160) }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    await access.requirePermission(data.idToken, "audit.read", await guard.callerIp());
    await access.acknowledgeAlert(data.id);
    return { ok: true };
  });

/* ------------------------------ Learning -------------------------------- */

export const adminLearningOverview = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    await access.requirePermission(data.idToken, "learning.manage", await guard.callerIp());
    const learning = await import("./learning.server");
    const [overview, subscriptions] = await Promise.all([
      learning.learningOverview(),
      learning.listLearningSubscriptions(200),
    ]);
    return { overview, subscriptions };
  });

export const adminReviewSafetyFlag = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), id: z.string().trim().min(1).max(160) }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "learning.safety",
      await guard.callerIp(),
    );
    const learning = await import("./learning.server");
    await learning.markSafetyReviewed(data.id);
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "safety.reviewed",
      target: data.id,
      summary: "Reviewed a child-safety flag",
      ip: identity.ip,
      severity: "sensitive",
    });
    return { ok: true };
  });

export const adminRevokeCertificate = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), code: z.string().trim().min(6).max(40) }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "learning.certificates",
      await guard.callerIp(),
    );
    const learning = await import("./learning.server");
    await learning.revokeCertificate(data.code.trim().toUpperCase());
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "certificate.revoke",
      target: data.code,
      summary: `Revoked certificate ${data.code}`,
      ip: identity.ip,
      severity: "sensitive",
    });
    return { ok: true };
  });
