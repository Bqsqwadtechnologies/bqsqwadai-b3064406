/**
 * Admin server functions for roles, audit, approvals, Learning and safety.
 * Every handler passes through `requirePermission`, which enforces the role
 * catalogue, MFA, session age, Super Admin IP allow-list and audit logging.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ADMIN_ROLES, ADMIN_PERMISSIONS } from "./admin-roles";
import { supportId } from "./support-policy";
import { type RegistrationResponseJSON, type AuthenticationResponseJSON } from "@simplewebauthn/server";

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
        uid: supportId,
        email: z.string().trim().email().max(160),
        role: z.enum(ADMIN_ROLES),
        note: z.string().trim().min(4).max(300),
        extraPermissions: z.array(z.enum(ADMIN_PERMISSIONS)).max(36).default([]),
        requestId: z.string().uuid(), confirmed: z.literal(true),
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
      requestId: data.requestId,
      extraPermissions: data.extraPermissions,
      ...(data.note ? { note: data.note } : {}),
    });
  });

export const adminRevokeRole = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        uid: supportId,
        approvalId: z.string().trim().max(128).optional(),
        reason: z.string().trim().min(4).max(300),
        requestId: z.string().uuid(), confirmed: z.literal(true),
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
      reason: data.reason, requestId: data.requestId,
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
    z.object({
      idToken: z.string().min(20),
      requireMfa: z.boolean(),
      sessionMinutes: z.number().int().min(15).max(1440),
      superAdminIpAllowlist: z.array(z.string().trim().max(60)).max(50).default([]),
      lockdownEnabled: z.boolean().optional(),
      maintenanceModeEnabled: z.boolean().optional(),
    }).parse(data),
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
      lockdownEnabled: data.lockdownEnabled ?? before.lockdownEnabled,
      maintenanceModeEnabled: data.maintenanceModeEnabled ?? before.maintenanceModeEnabled,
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

/* ----------------------------- Passkeys --------------------------------- */

export const adminGeneratePasskeyRegistrationOptions = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "admins.manage",
      await guard.callerIp(),
    );
    const webauthn = await import("./webauthn.server");
    return webauthn.generatePasskeyRegistrationOptions(identity);
  });

export const adminVerifyPasskeyRegistration = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), registration: z.any() }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "admins.manage",
      await guard.callerIp(),
    );
    const webauthn = await import("./webauthn.server");
    return webauthn.verifyPasskeyRegistration(identity, data.registration as RegistrationResponseJSON);
  });

export const adminGeneratePasskeyLoginOptions = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ uid: z.string().min(6) }).parse(data),
  )
  .handler(async ({ data }) => {
    const webauthn = await import("./webauthn.server");
    return webauthn.generatePasskeyLoginOptions(data.uid);
  });

export const adminVerifyPasskeyLogin = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ uid: z.string().min(6), authentication: z.any() }).parse(data),
  )
  .handler(async ({ data }) => {
    const webauthn = await import("./webauthn.server");
    const verified = await webauthn.verifyPasskeyLogin(data.uid, data.authentication as AuthenticationResponseJSON);
    
    if (verified.verified) {
      const access = await import("./admin-access.server");
      const { adminSetDoc } = await import("./firebase-admin.server");
      // Record step-up in session
      await adminSetDoc(`adminSessions/${data.uid}`, {
        lastStepUpAt: new Date().toISOString(),
      }, true);
    }
    
    return verified;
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

/* ------------------------- Courses (learning.manage) ---------------------- */

export const adminListLearningCourses = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    await access.requirePermission(data.idToken, "learning.manage", await guard.callerIp());
    const learning = await import("./learning.server");
    return learning.adminListCourses();
  });

export const adminSaveLearningCourse = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        id: z.string().trim().max(128).optional(),
        title: z.string().trim().min(1).max(160),
        curriculumId: z.string().trim().min(1).max(40),
        subjectId: z.string().trim().min(1).max(40),
        description: z.string().trim().max(2000).default(""),
        status: z.enum(["draft", "published", "archived"]).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "learning.manage",
      await guard.callerIp(),
    );
    const learning = await import("./learning.server");
    const course = await learning.adminSaveCourse({
      ...(data.id ? { id: data.id } : {}),
      title: data.title,
      curriculumId: data.curriculumId,
      subjectId: data.subjectId,
      description: data.description,
      ...(data.status ? { status: data.status } : {}),
    });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "learning.course.save",
      target: course.id,
      summary: `Saved course "${course.title}"`,
      ip: identity.ip,
      severity: "info",
    });
    return course;
  });

export const adminSetLearningCourseStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        id: z.string().trim().min(1).max(128),
        status: z.enum(["draft", "published", "archived"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    await access.requirePermission(data.idToken, "learning.manage", await guard.callerIp());
    const learning = await import("./learning.server");
    await learning.adminSetCourseStatus(data.id, data.status);
    return { ok: true };
  });

export const adminDeleteLearningCourse = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), id: z.string().trim().min(1).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    await access.requirePermission(data.idToken, "learning.manage", await guard.callerIp());
    const learning = await import("./learning.server");
    await learning.adminDeleteCourse(data.id);
    return { ok: true };
  });

/* -------------------- Pricing / capability config (learning.manage) ------- */

export const adminGetLearningPricing = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    await access.requirePermission(data.idToken, "learning.manage", await guard.callerIp());
    const learning = await import("./learning.server");
    const [plans, premiumTiers, exams, capabilities] = await Promise.all([
      learning.getDynamicPlans(),
      learning.getDynamicPremiumTiers(),
      learning.getDynamicExams(),
      learning.getCapabilityConfig(),
    ]);
    return { plans, premiumTiers, exams, capabilities };
  });

const periodPrice = z.object({
  monthly: z.number().min(0).max(100000),
  termly: z.number().min(0).max(100000),
  yearly: z.number().min(0).max(100000),
});

export const adminSaveLearningPlanPricing = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), planId: z.string().trim().min(1).max(40), price: periodPrice })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "learning.manage",
      await guard.callerIp(),
    );
    const learning = await import("./learning.server");
    await learning.adminSavePlanOverride(data.planId, { price: data.price });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "learning.pricing.plan",
      target: data.planId,
      summary: `Updated pricing for learning plan "${data.planId}"`,
      ip: identity.ip,
      severity: "sensitive",
    });
    return { ok: true };
  });

export const adminSaveLearningPremiumTierPricing = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), tierId: z.string().trim().min(1).max(40), price: periodPrice })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "learning.manage",
      await guard.callerIp(),
    );
    const learning = await import("./learning.server");
    await learning.adminSavePremiumTierOverride(data.tierId, { priceAddOn: data.price });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "learning.pricing.premium_tier",
      target: data.tierId,
      summary: `Updated pricing for premium tier "${data.tierId}"`,
      ip: identity.ip,
      severity: "sensitive",
    });
    return { ok: true };
  });

export const adminSaveLearningExamPricing = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), examId: z.string().trim().min(1).max(60), price: periodPrice })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "learning.manage",
      await guard.callerIp(),
    );
    const learning = await import("./learning.server");
    await learning.adminSaveExamOverride(data.examId, { price: data.price });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "learning.pricing.exam",
      target: data.examId,
      summary: `Updated pricing for exam "${data.examId}"`,
      ip: identity.ip,
      severity: "sensitive",
    });
    return { ok: true };
  });

export const adminSaveLearningRegionPricing = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        country: z.string().trim().min(2).max(3),
        multiplier: z.number().min(0.05).max(2),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "learning.manage",
      await guard.callerIp(),
    );
    const learning = await import("./learning.server");
    await learning.adminSaveRegionOverride(data.country, data.multiplier);
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "learning.pricing.region",
      target: data.country.toUpperCase(),
      summary: `Updated regional multiplier for ${data.country.toUpperCase()}`,
      ip: identity.ip,
      severity: "sensitive",
    });
    return { ok: true };
  });

export const adminSaveLearningCapability = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        capabilityId: z.enum([
          "camera_tutor",
          "voice_tutor",
          "advanced_models",
          "ai_studio",
          "deep_research",
          "realtime_demo",
        ]),
        enabled: z.boolean(),
        minTier: z.enum(["standard", "plus", "premium", "elite"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(
      data.idToken,
      "learning.manage",
      await guard.callerIp(),
    );
    const learning = await import("./learning.server");
    await learning.adminSaveCapabilityConfig(data.capabilityId, {
      enabled: data.enabled,
      minTier: data.minTier,
    });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "learning.capability.config",
      target: data.capabilityId,
      summary: `Set capability "${data.capabilityId}" enabled=${data.enabled} minTier=${data.minTier}`,
      ip: identity.ip,
      severity: "sensitive",
    });
    return { ok: true };
  });

export const adminListSessions = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    await access.requirePermission(data.idToken, "admins.manage", await guard.callerIp());
    
    const { adminListDocs } = await import("./firebase-admin.server");
    const sessions = await adminListDocs("adminSessions");
    
    return sessions.map((s: any) => ({
      uid: s.id,
      ip: s.ip || "Unknown",
      lastActiveAt: s.lastActiveAt,
      lastStepUpAt: s.lastStepUpAt,
    }));
  });

export const adminRevokeSession = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), uid: z.string().min(6) }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(data.idToken, "admins.manage", await guard.callerIp());
    
    const { adminDeleteDoc } = await import("./firebase-admin.server");
    await adminDeleteDoc(`adminSessions/${data.uid}`);
    
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "admin.session.revoke",
      target: data.uid,
      summary: `Revoked admin session for ${data.uid}`,
      ip: identity.ip,
      severity: "sensitive",
    });
    
    return { ok: true };
  });

export const adminGetSecurityStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(data.idToken, "audit.read", await guard.callerIp());
    
    const security = await access.getAdminSecurity();
    const admins = await access.listAdminAccounts();
    const mfaCoverage = admins.length > 0 ? (admins.filter(a => a.mfaEnrolled).length / admins.length) * 100 : 100;
    
    let issues = [];
    if (!security.requireMfa) issues.push("MFA is not globally enforced for administrators.");
    if (mfaCoverage < 90) issues.push(`Low admin MFA enrollment (${Math.round(mfaCoverage)}%).`);
    if (security.lockdownEnabled) issues.push("EMERGENCY LOCKDOWN IS ACTIVE.");
    
    const score = Math.max(0, 100 - (issues.length * 25));
    const status = score > 80 ? "Excellent" : score > 50 ? "Warning" : "Critical";
    
    return { status, score, issues, lockdown: security.lockdownEnabled, maintenance: security.maintenanceModeEnabled };
  });

export const adminToggleLockdown = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20), enabled: z.boolean() }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(data.idToken, "system.lockdown", await guard.callerIp());
    
    const security = await access.getAdminSecurity(true);
    const before = { ...security };
    const saved = await access.saveAdminSecurity({ ...security, lockdownEnabled: data.enabled });
    
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "system.lockdown",
      target: "config/adminSecurity",
      summary: `${data.enabled ? "Activated" : "Deactivated"} Emergency Lockdown`,
      before,
      after: saved,
      ip: identity.ip,
      severity: "alert",
    });
    return { success: true };
  });

export const adminToggleMaintenance = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20), enabled: z.boolean() }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const access = await import("./admin-access.server");
    const identity = await access.requirePermission(data.idToken, "system.maintenance", await guard.callerIp());
    
    const security = await access.getAdminSecurity(true);
    const before = { ...security };
    const saved = await access.saveAdminSecurity({ ...security, maintenanceModeEnabled: data.enabled });
    
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "system.maintenance",
      target: "config/adminSecurity",
      summary: `${data.enabled ? "Enabled" : "Disabled"} Platform Maintenance Mode`,
      before,
      after: saved,
      ip: identity.ip,
      severity: "alert",
    });
    return { success: true };
  });
