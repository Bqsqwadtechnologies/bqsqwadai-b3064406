/**
 * Unified admin access control — server only.
 *
 * Every admin capability across BQ Sqwad AI core, the Business Plan and
 * BQ Sqwad Learning is authorized through `requirePermission` in this file.
 * A hidden route or a disabled button is never the protection: the role is
 * re-read from Firestore on *every* request, so a revoked or downgraded admin
 * loses access immediately.
 *
 * Firestore
 *  - adminAccounts/{uid}      role grant (role, grantedBy, mfaEnrolled, revoked)
 *  - adminAudit/{id}          append-only audit trail (never updated, never deleted)
 *  - adminAlerts/{id}         real-time Super Admin alerts for sensitive actions
 *  - adminApprovals/{id}      four-eyes approval requests
 *  - adminLoginAttempts/{ip}  failed admin sign-in counters (rate limiting)
 *  - config/adminSecurity     MFA enforcement, session length, IP allow-list
 */
import { decodeJwt } from "jose";
import {
  adminGetDoc,
  adminQuery,
  adminSetDoc,
  adminAtomicDocuments,
  ADMIN_EMAIL,
  verifyIdToken,
  type VerifiedUser,
} from "@/lib/firebase-admin.server";
import {
  ACCESS_REVIEW_DAYS,
  ADMIN_BULK_LIMIT,
  ADMIN_LOGIN_MAX_FAILURES,
  ADMIN_LOGIN_WINDOW_MINUTES,
  ADMIN_ROLES,
  ADMIN_PERMISSIONS,
  hasAdminPermission,
  FOUR_EYES_ACTIONS,
  ROLE_PERMISSIONS,
  ROLE_USER_FIELDS,
  type AdminPermission,
  type AdminRole,
  type SensitiveAction,
} from "@/lib/admin-roles";

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

export class AdminAccessError extends Error {
  code: string;
  constructor(message: string, code = "forbidden") {
    super(message);
    this.name = "AdminAccessError";
    this.code = code;
  }
}

/* -------------------------------------------------------------------------- */
/* Security configuration                                                      */
/* -------------------------------------------------------------------------- */

export type AdminSecurityConfig = {
  /** Every admin except the platform owner must sign in with a second factor. */
  requireMfa: boolean;
  /** Maximum age of an admin session before re-authentication is demanded. */
  sessionMinutes: number;
  /** Optional IP allow-list for Super Admin access. Empty = disabled. */
  superAdminIpAllowlist: string[];
  /** EMERGENCY LOCKDOWN: Blocks all sensitive actions for everyone except Super Admin. */
  lockdownEnabled: boolean;
  /** MAINTENANCE MODE: Production-wide maintenance mode for the public app. */
  maintenanceModeEnabled: boolean;
  updatedAt?: string;
};

const DEFAULT_SECURITY: AdminSecurityConfig = {
  requireMfa: true,
  sessionMinutes: 120,
  superAdminIpAllowlist: [],
  lockdownEnabled: false,
  maintenanceModeEnabled: false,
};

let securityCache: { value: AdminSecurityConfig; at: number } | null = null;

export async function getAdminSecurity(force = false): Promise<AdminSecurityConfig> {
  if (!force && securityCache && Date.now() - securityCache.at < 20_000) return securityCache.value;
  let value = DEFAULT_SECURITY;
  try {
    const doc = await adminGetDoc("config/adminSecurity");
    if (doc) {
      value = {
        requireMfa:
          doc.requireMfa === undefined ? DEFAULT_SECURITY.requireMfa : doc.requireMfa === true,
        sessionMinutes: Number(doc.sessionMinutes) || DEFAULT_SECURITY.sessionMinutes,
        superAdminIpAllowlist: Array.isArray(doc.superAdminIpAllowlist)
          ? (doc.superAdminIpAllowlist as unknown[]).map((v) => String(v)).filter(Boolean)
          : [],
        lockdownEnabled: doc.lockdownEnabled === true,
        maintenanceModeEnabled: doc.maintenanceModeEnabled === true,
        updatedAt: doc.updatedAt ? String(doc.updatedAt) : undefined,
      };
    }
  } catch (error) {
    console.error("getAdminSecurity failed, using defaults", error);
  }
  securityCache = { value, at: Date.now() };
  return value;
}

export async function saveAdminSecurity(next: AdminSecurityConfig): Promise<AdminSecurityConfig> {
  const value: AdminSecurityConfig = {
    requireMfa: next.requireMfa,
    sessionMinutes: Math.min(1440, Math.max(15, Math.round(next.sessionMinutes))),
    superAdminIpAllowlist: next.superAdminIpAllowlist.slice(0, 50),
    lockdownEnabled: next.lockdownEnabled === true,
    maintenanceModeEnabled: next.maintenanceModeEnabled === true,
    updatedAt: new Date().toISOString(),
  };
  await adminSetDoc("config/adminSecurity", { ...value, updatedAt: new Date().toISOString() });
  securityCache = { value, at: Date.now() };
  return value;
}

/* -------------------------------------------------------------------------- */
/* Admin accounts                                                              */
/* -------------------------------------------------------------------------- */

export type AdminAccount = {
  uid: string;
  email: string;
  role: AdminRole;
  /** Extra permissions granted on top of the role, if any. */
  extraPermissions: AdminPermission[];
  mfaEnrolled: boolean;
  revoked: boolean;
  grantedBy: string;
  grantedAt: string;
  lastReviewedAt: string;
  note?: string;
};

function mapAdmin(row: Record<string, unknown>): AdminAccount {
  const role = String(row.role ?? "support_admin") as AdminRole;
  return {
    uid: String(row.uid ?? row.id ?? ""),
    email: String(row.email ?? ""),
    role: (ADMIN_ROLES as readonly string[]).includes(role) ? role : "support_admin",
    extraPermissions: Array.isArray(row.extraPermissions)
      ? (row.extraPermissions as unknown[]).map((v) => String(v) as AdminPermission).filter(v => ADMIN_PERMISSIONS.includes(v))
      : [],
    mfaEnrolled: row.mfaEnrolled === true,
    revoked: row.revoked === true,
    grantedBy: String(row.grantedBy ?? ""),
    grantedAt: String(row.grantedAt ?? ""),
    lastReviewedAt: String(row.lastReviewedAt ?? row.grantedAt ?? ""),
    ...(row.note ? { note: String(row.note) } : {}),
  };
}

export async function getAdminAccount(uid: string): Promise<AdminAccount | null> {
  const doc = await adminGetDoc(`adminAccounts/${uid}`);
  return doc ? mapAdmin({ ...doc, uid }) : null;
}

export async function listAdminAccounts(): Promise<AdminAccount[]> {
  const rows = await adminQuery({ from: [{ collectionId: "adminAccounts" }], limit: 200 });
  return rows.map((r) => mapAdmin(r)).sort((a, b) => a.email.localeCompare(b.email));
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

/* -------------------------------------------------------------------------- */
/* Identity resolution                                                         */
/* -------------------------------------------------------------------------- */

export type AdminIdentity = {
  uid: string;
  email: string;
  role: AdminRole;
  permissions: AdminPermission[];
  isOwner: boolean;
  isSuperAdmin: boolean;
  mfa: boolean;
  ip: string | null;
  /** Fields this role is permitted to see on a user record. */
  userFields: "all" | string[];
  sessionAgeMinutes: number;
  reviewDueInDays: number;
};

/** MFA and session age are read from the token itself, not from client state. */
function tokenFacts(idToken: string): { mfa: boolean; sessionAgeMinutes: number } {
  try {
    const payload = decodeJwt(idToken) as Record<string, unknown> & {
      auth_time?: number;
      firebase?: { sign_in_second_factor?: string };
    };
    const authTime = Number(payload.auth_time) || 0;
    return {
      mfa: Boolean(payload.firebase?.sign_in_second_factor),
      sessionAgeMinutes: authTime ? Math.max(0, (Date.now() / 1000 - authTime) / 60) : 0,
    };
  } catch {
    return { mfa: false, sessionAgeMinutes: 0 };
  }
}

/**
 * Resolve the caller's admin identity. Throws `AdminAccessError` when the
 * caller is not an admin, has been revoked, is missing MFA, is outside the
 * IP allow-list, or the admin session has aged out.
 */
export async function resolveAdmin(
  idToken: string,
  ip: string | null = null,
): Promise<AdminIdentity> {
  const security = await getAdminSecurity();

  let user: VerifiedUser;
  try {
    user = await verifyIdToken(idToken);
  } catch {
    await recordLoginFailure(ip, "invalid-token");
    throw new AdminAccessError(
      "Your session is no longer valid. Please sign in again.",
      "unauthenticated",
    );
  }

  const email = user.email ?? "";
  const owner = user.emailVerified && isOwnerEmail(email);
  const account = await getAdminAccount(user.uid);
  const facts = tokenFacts(idToken);
  const session = await adminGetDoc(`adminSessions/${user.uid}`);


  if (!user.isSuperAdmin && !owner) {
    if (!account || account.revoked) {
      await recordLoginFailure(ip, `not-admin:${email}`);
      await auditLog({
        actorUid: user.uid,
        actorEmail: email,
        role: "support_admin",
        action: "access.denied",
        target: "admin",
        summary: "Non-admin account attempted an admin action",
        ip,
        severity: "alert",
      });
      const { recordSecurityEvent } = await import("@/lib/monitoring.server");
      await recordSecurityEvent({
        kind: "admin.denied",
        subject: email || user.uid,
        detail: "A non-admin account attempted an admin action.",
        ip,
      }).catch(() => undefined);
      throw new AdminAccessError("Administrator access required.", "forbidden");
    }
    if (!user.emailVerified) {
      throw new AdminAccessError("Verify your email address before using admin tools.", "email");
    }
    if (security.requireMfa && !facts.mfa && !account.mfaEnrolled) {
      throw new AdminAccessError(
        "Multi-factor authentication is mandatory for admin accounts. Enrol a second factor to continue.",
        "mfa",
      );
    }
  }

  const lastActive = session?.lastActiveAt ? new Date(session.lastActiveAt).getTime() : 0;
  
  // Platform Owner Bypass: The platform owner (isaacoshiomole0@gmail.com) 
  // is exempt from the strict idle timeout and session expiration to ensure 
  // uninterrupted administrative control.
  const isIdle = !user.isSuperAdmin && lastActive > 0 && Date.now() - lastActive > 30 * 60 * 1000;
  const isExpired = !user.isSuperAdmin && facts.sessionAgeMinutes > security.sessionMinutes;

  if (isExpired || isIdle) {
    // Revoke the session document if it's expired or idle
    if (session) {
      await adminSetDoc(`adminSessions/${user.uid}`, { 
        expired: true, 
        expiredAt: new Date().toISOString(),
        reason: isIdle ? "idle" : "age"
      }, true);
    }
    throw new AdminAccessError(
      isIdle ? "Session expired due to inactivity." : "Admin sessions expire quickly for safety. Please sign in again to continue.",
      "reauth",
    );
  }

  const role: AdminRole = user.isSuperAdmin || owner ? "super_admin" : account?.role ?? "support_admin";

  if (role === "super_admin" && security.superAdminIpAllowlist.length > 0) {
    if (!ip || !security.superAdminIpAllowlist.includes(ip)) {
      await auditLog({
        actorUid: user.uid,
        actorEmail: email,
        role,
        action: "access.denied",
        target: "admin",
        summary: `Super Admin access from a non-allow-listed IP (${ip ?? "unknown"})`,
        ip,
        severity: "alert",
      });
      throw new AdminAccessError("This network is not allow-listed for Super Admin access.", "ip");
    }
  }

  const permissions = Array.from(
    new Set<AdminPermission>([...ROLE_PERMISSIONS[role], ...(account?.extraPermissions ?? [])]),
  );
  const reviewed = account?.lastReviewedAt ? Date.parse(account.lastReviewedAt) : Date.now();
  const reviewDueInDays = Math.round(
    ACCESS_REVIEW_DAYS -
      (Date.now() - (Number.isFinite(reviewed) ? reviewed : Date.now())) / 86_400_000,
  );

  return {
    uid: user.uid,
    email,
    role,
    permissions,
    isOwner: owner,
    isSuperAdmin: user.isSuperAdmin || owner,
    mfa: facts.mfa || account?.mfaEnrolled === true,
    ip,
    userFields: ROLE_USER_FIELDS[role],
    sessionAgeMinutes: Math.round(facts.sessionAgeMinutes),
    reviewDueInDays,
  };
}

/**
 * Verify if the session had a recent step-up authentication.
 */
export async function hasRecentStepUp(uid: string): Promise<boolean> {
  const session = await adminGetDoc(`adminSessions/${uid}`);
  if (!session || !session.lastStepUpAt) return false;
  const lastStepUp = new Date(session.lastStepUpAt).getTime();
  const fiveMinutes = 5 * 60 * 1000;
  return Date.now() - lastStepUp < fiveMinutes;
}

/** The single gate every admin capability must pass through. */
export async function requirePermission(
  idToken: string,
  permission: AdminPermission,
  ip: string | null = null,
  approvalId?: string,
): Promise<AdminIdentity> {
  const security = await getAdminSecurity();
  const identity = await resolveAdmin(idToken, ip);

  // Admin dashboard password: when set, every admin action needs a recent unlock.
  const pc = await import("./admin-passcode.server");
  if (!(await pc.isUnlocked(identity.uid))) {
    throw new AdminAccessError("Enter the admin dashboard password to continue.", "passcode_required");
  }


  // Authoritative server-side check: Ensure the role actually grants this permission
  // regardless of what the token claims.
  const allowed = identity.role === "super_admin" || hasAdminPermission(identity.role, identity.permissions, permission);
  if (!allowed) {
     throw new AdminAccessError(
      `Your admin role (${identity.role}) is not permitted to perform the "${permission}" action.`,
      "forbidden",
    );
  }

  // EMERGENCY LOCKDOWN ENFORCEMENT
  if (security.lockdownEnabled && identity.role !== "super_admin" && !identity.isOwner) {
    // During lockdown, non-super admins are read-only for sensitive areas
    const action = permissionToAction(permission);
    if (action || permission.includes(".manage") || permission.includes(".delete") || permission.includes(".refund")) {
      await auditLog({
        actorUid: identity.uid,
        actorEmail: identity.email,
        role: identity.role,
        action: "access.lockdown_blocked",
        target: permission,
        summary: `Blocked by Emergency Lockdown: ${identity.role} attempted "${permission}"`,
        ip,
        severity: "alert",
      });
      throw new AdminAccessError(
        "Platform is currently in Emergency Lockdown. Sensitive operations are suspended.",
        "lockdown",
      );
    }
  }
  
  if (identity.role !== "super_admin" && !identity.isOwner && !identity.permissions.includes(permission)) {
    await auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "access.denied",
      target: permission,
      summary: `Blocked: ${identity.role} attempted "${permission}"`,
      ip,
      severity: "alert",
    });
    throw new AdminAccessError(
      `Your admin role (${identity.role}) is not permitted to do that.`,
      "forbidden",
    );
  }

  // Handle sensitive actions requiring step-up or four-eyes approval
  const action = permissionToAction(permission);
  if (action) {
    const { STEP_UP_ACTIONS } = await import("./admin-roles");
    if (STEP_UP_ACTIONS.includes(action)) {
      const steppedUp = await hasRecentStepUp(identity.uid);
      if (!steppedUp) {
        throw new AdminAccessError("Step-up authentication required for this sensitive action.", "step-up");
      }
    }

    if (needsSecondApproval(action)) {
      await consumeApproval({
        identity,
        approvalId,
        action,
        target: "restricted-operation",
      });
    }
  }

  // Update session activity
  await adminSetDoc(`adminSessions/${identity.uid}`, {
    lastActiveAt: new Date().toISOString(),
    ip,
  }, true);

  return identity;
}

function permissionToAction(perm: AdminPermission): SensitiveAction | null {
  if (perm === "users.delete") return "account.delete";
  if (perm === "admins.manage") return "access.revoke";
  if (perm === "pricing.manage") return "pricing.change";
  if (perm === "system.lockdown") return "system.lockdown";
  if (perm === "system.maintenance") return "system.maintenance";
  return null;
}


/** Filter a user record down to the fields the caller's role may see. */
export function projectUser<T extends Record<string, unknown>>(
  identity: AdminIdentity,
  row: T,
): Partial<T> {
  if (identity.userFields === "all") return row;
  const out: Partial<T> = {};
  for (const key of identity.userFields) {
    if (key in row) (out as Record<string, unknown>)[key] = row[key];
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Immutable audit log                                                         */
/* -------------------------------------------------------------------------- */

export type AuditEntry = {
  id: string;
  actorUid: string;
  actorEmail: string;
  role: AdminRole;
  action: string;
  target: string;
  summary: string;
  before?: string;
  after?: string;
  ip: string | null;
  severity: "info" | "sensitive" | "alert";
  createdAt: string;
};

/**
 * Append one audit record. There is deliberately no update or delete helper in
 * this module: history is immutable for every role, Super Admin included.
 */
export async function auditLog(entry: {
  actorUid: string;
  actorEmail: string;
  role: AdminRole;
  action: string;
  target: string;
  summary: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  severity?: AuditEntry["severity"];
}): Promise<void> {
  const id = `${Date.now()}_${newId()}`;
  const scrub = (obj: any): any => {
    if (!obj || typeof obj !== "object") return obj;
    const out = Array.isArray(obj) ? [...obj] : { ...obj };
    const secretKeys = ["password", "token", "secret", "key", "api_key", "credential", "auth", "totp"];
    for (const k in out) {
      if (secretKeys.some(s => k.toLowerCase().includes(s))) {
        out[k] = "[REDACTED]";
      } else if (typeof out[k] === "object") {
        out[k] = scrub(out[k]);
      }
    }
    return out;
  };
  const serialize = (value: unknown) => {
    if (value === undefined) return "";
    const scrubbed = scrub(value);
    return typeof scrubbed === "string"
      ? scrubbed.slice(0, 4000)
      : JSON.stringify(scrubbed).slice(0, 4000);
  };
  const severity = entry.severity ?? "info";
  try {
    await adminSetDoc(
      `adminAudit/${id}`,
      {
        actorUid: entry.actorUid,
        actorEmail: entry.actorEmail,
        role: entry.role,
        action: entry.action,
        target: entry.target,
        summary: entry.summary.slice(0, 1000),
        before: serialize(entry.before),
        after: serialize(entry.after),
        ip: entry.ip ?? "",
        severity,
        createdAt: new Date().toISOString(),
      },
      false,
    );
    if (severity !== "info") {
      await adminSetDoc(`adminAlerts/${id}`, {
        actorEmail: entry.actorEmail,
        action: entry.action,
        target: entry.target,
        summary: entry.summary.slice(0, 500),
        severity,
        acknowledged: false,
        createdAt: new Date().toISOString(),
      });
    }
  } catch (error) {
    console.error("auditLog failed", error);
  }
}

export async function listAudit(
  opts: { limit?: number; search?: string } = {},
): Promise<AuditEntry[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "adminAudit" }],
    orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
    limit: Math.min(1000, opts.limit ?? 300),
  });
  const needle = opts.search?.trim().toLowerCase();
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      actorUid: String(r.actorUid ?? ""),
      actorEmail: String(r.actorEmail ?? ""),
      role: String(r.role ?? "platform_admin") as AdminRole,
      action: String(r.action ?? ""),
      target: String(r.target ?? ""),
      summary: String(r.summary ?? ""),
      before: r.before ? String(r.before) : undefined,
      after: r.after ? String(r.after) : undefined,
      ip: r.ip ? String(r.ip) : null,
      severity: (String(r.severity ?? "info") as AuditEntry["severity"]) ?? "info",
      createdAt: String(r.createdAt ?? ""),
    }))
    .filter((row) =>
      needle
        ? [row.actorEmail, row.action, row.target, row.summary, row.ip ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(needle)
        : true,
    );
}

export async function listAlerts(limit = 50) {
  const rows = await adminQuery({
    from: [{ collectionId: "adminAlerts" }],
    orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
    limit,
  });
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    actorEmail: String(r.actorEmail ?? ""),
    action: String(r.action ?? ""),
    target: String(r.target ?? ""),
    summary: String(r.summary ?? ""),
    severity: String(r.severity ?? "sensitive"),
    acknowledged: r.acknowledged === true,
    createdAt: String(r.createdAt ?? ""),
  }));
}

export async function acknowledgeAlert(id: string): Promise<void> {
  await adminSetDoc(`adminAlerts/${id}`, {
    acknowledged: true,
    acknowledgedAt: new Date().toISOString(),
  });
}

/* -------------------------------------------------------------------------- */
/* Admin sign-in rate limiting                                                 */
/* -------------------------------------------------------------------------- */

function ipKey(ip: string | null): string {
  return (ip ?? "unknown").replace(/[^a-zA-Z0-9._:-]/g, "_").slice(0, 80);
}

export async function assertLoginAllowed(ip: string | null): Promise<void> {
  const doc = await adminGetDoc(`adminLoginAttempts/${ipKey(ip)}`).catch(() => null);
  if (!doc) return;
  const windowStart = Date.parse(String(doc.windowStart ?? "")) || 0;
  const fresh = Date.now() - windowStart < ADMIN_LOGIN_WINDOW_MINUTES * 60_000;
  if (fresh && (Number(doc.failures) || 0) >= ADMIN_LOGIN_MAX_FAILURES) {
    throw new AdminAccessError(
      "Too many failed admin attempts from this network. Try again later.",
      "rate_limited",
    );
  }
}

export async function recordLoginFailure(ip: string | null, reason: string): Promise<void> {
  const key = ipKey(ip);
  try {
    const doc = await adminGetDoc(`adminLoginAttempts/${key}`);
    const windowStart = Date.parse(String(doc?.windowStart ?? "")) || 0;
    const fresh = Date.now() - windowStart < ADMIN_LOGIN_WINDOW_MINUTES * 60_000;
    const failures = fresh ? (Number(doc?.failures) || 0) + 1 : 1;
    await adminSetDoc(`adminLoginAttempts/${key}`, {
      failures,
      reason,
      ip: ip ?? "",
      windowStart: fresh ? new Date(windowStart).toISOString() : new Date().toISOString(),
      lastAt: new Date().toISOString(),
    });
    if (failures === ADMIN_LOGIN_MAX_FAILURES) {
      const { recordSecurityEvent } = await import("@/lib/monitoring.server");
      await recordSecurityEvent({
        kind: "auth.bruteforce",
        subject: ip ?? "unknown IP",
        detail: `${failures} failed admin access attempts (${reason}).`,
        ip,
      }).catch(() => undefined);
      await adminSetDoc(`adminAlerts/${Date.now()}_${key}`, {
        actorEmail: "unknown",
        action: "admin.login.blocked",
        target: ip ?? "unknown",
        summary: `${failures} failed admin access attempts from ${ip ?? "an unknown IP"} (${reason})`,
        severity: "alert",
        acknowledged: false,
        createdAt: new Date().toISOString(),
      });
    }
  } catch (error) {
    console.error("recordLoginFailure failed", error);
  }
}

export async function clearLoginFailures(ip: string | null): Promise<void> {
  await adminSetDoc(`adminLoginAttempts/${ipKey(ip)}`, {
    failures: 0,
    windowStart: new Date().toISOString(),
    lastAt: new Date().toISOString(),
  }).catch(() => undefined);
}

/* -------------------------------------------------------------------------- */
/* Four-eyes approvals                                                         */
/* -------------------------------------------------------------------------- */

export type ApprovalRequest = {
  id: string;
  action: SensitiveAction;
  target: string;
  reason: string;
  payload: string;
  requestedBy: string;
  requestedByUid: string;
  approvedBy?: string;
  status: "pending" | "approved" | "used" | "rejected";
  createdAt: string;
};

export function needsSecondApproval(action: SensitiveAction): boolean {
  return FOUR_EYES_ACTIONS.includes(action);
}

export async function requestApproval(input: {
  identity: AdminIdentity;
  action: SensitiveAction;
  target: string;
  reason: string;
  payload?: Record<string, unknown>;
}): Promise<ApprovalRequest> {
  const id = newId();
  const record = {
    action: input.action,
    target: input.target,
    reason: input.reason.slice(0, 500),
    payload: JSON.stringify(input.payload ?? {}).slice(0, 4000),
    requestedBy: input.identity.email,
    requestedByUid: input.identity.uid,
    status: "pending" as const,
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(`adminApprovals/${id}`, record, false);
  await auditLog({
    actorUid: input.identity.uid,
    actorEmail: input.identity.email,
    role: input.identity.role,
    action: "approval.requested",
    target: `${input.action}:${input.target}`,
    summary: `Requested a second approval for ${input.action} on ${input.target}`,
    ip: input.identity.ip,
    severity: "sensitive",
  });
  return { id, ...record };
}

export async function listApprovals(limit = 50): Promise<ApprovalRequest[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "adminApprovals" }],
    orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
    limit,
  });
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    action: String(r.action ?? "") as SensitiveAction,
    target: String(r.target ?? ""),
    reason: String(r.reason ?? ""),
    payload: String(r.payload ?? "{}"),
    requestedBy: String(r.requestedBy ?? ""),
    requestedByUid: String(r.requestedByUid ?? ""),
    approvedBy: r.approvedBy ? String(r.approvedBy) : undefined,
    status: (String(r.status ?? "pending") as ApprovalRequest["status"]) ?? "pending",
    createdAt: String(r.createdAt ?? ""),
  }));
}

/**
 * Approve or reject a pending request. The requester can never approve their
 * own request unless they are the only admin account on the platform (the
 * single-operator case), which is recorded explicitly in the audit trail.
 */
export async function decideApproval(input: {
  identity: AdminIdentity;
  id: string;
  approve: boolean;
}): Promise<void> {
  const doc = await adminGetDoc(`adminApprovals/${input.id}`);
  if (!doc) throw new AdminAccessError("That approval request no longer exists.", "not_found");
  if (String(doc.status) !== "pending") {
    throw new AdminAccessError("That request has already been decided.", "conflict");
  }
  const soleAdmin = (await listAdminAccounts()).filter((a) => !a.revoked).length === 0;
  if (String(doc.requestedByUid) === input.identity.uid && !(input.identity.isOwner && soleAdmin)) {
    throw new AdminAccessError("A second admin must approve this action.", "four_eyes");
  }
  await adminSetDoc(`adminApprovals/${input.id}`, {
    status: input.approve ? "approved" : "rejected",
    approvedBy: input.identity.email,
    decidedAt: new Date().toISOString(),
  });
  await auditLog({
    actorUid: input.identity.uid,
    actorEmail: input.identity.email,
    role: input.identity.role,
    action: input.approve ? "approval.granted" : "approval.rejected",
    target: `${String(doc.action)}:${String(doc.target)}`,
    summary: `${input.approve ? "Approved" : "Rejected"} ${String(doc.action)} on ${String(doc.target)}`,
    ip: input.identity.ip,
    severity: "sensitive",
  });
}

/** Consume an approved request exactly once, right before executing the action. */
export async function consumeApproval(input: {
  identity: AdminIdentity;
  approvalId: string | undefined;
  action: SensitiveAction;
  target: string;
}): Promise<void> {
  if (!needsSecondApproval(input.action)) return;
  if (!input.approvalId) {
    throw new AdminAccessError(
      "This action needs a second admin's approval. Raise an approval request first.",
      "four_eyes",
    );
  }
  const doc = await adminGetDoc(`adminApprovals/${input.approvalId}`);
  if (!doc || String(doc.status) !== "approved") {
    throw new AdminAccessError("That action has not been approved by a second admin.", "four_eyes");
  }
  if (String(doc.action) !== input.action || String(doc.target) !== input.target) {
    throw new AdminAccessError("The approval does not match this action.", "four_eyes");
  }
  await adminSetDoc(`adminApprovals/${input.approvalId}`, {
    status: "used",
    usedAt: new Date().toISOString(),
    usedBy: input.identity.email,
  });
}

export function assertBulkLimit(count: number): void {
  if (count > ADMIN_BULK_LIMIT) {
    throw new AdminAccessError(
      `Bulk actions are limited to ${ADMIN_BULK_LIMIT} accounts per request.`,
      "rate_limited",
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Admin lifecycle (Super Admin only — permission checked by the caller)       */
/* -------------------------------------------------------------------------- */

export async function grantAdminRole(input: {
  identity: AdminIdentity;
  uid: string;
  email: string;
  role: AdminRole;
  extraPermissions?: AdminPermission[];
  note?: string;
  requestId: string;
}): Promise<AdminAccount> {
  if (input.identity.role !== "super_admin") throw new AdminAccessError("Only Super Admin may manage roles.");
  if (input.uid === input.identity.uid || isOwnerEmail(input.email) || input.role === "super_admin")
    throw new AdminAccessError("The owner cannot be replaced or modified through delegated role grants.");
  if (!input.note || input.note.trim().length < 4) throw new AdminAccessError("A reason is required.");
  const profile = await adminGetDoc(`users/${input.uid}`);
  if (!profile || String(profile.email ?? "").toLowerCase() !== input.email.toLowerCase())
    throw new AdminAccessError("UID and email must match an existing account.");
  const before = await getAdminAccount(input.uid);
  const record = {
    uid: input.uid,
    email: input.email.toLowerCase(),
    role: input.role,
    extraPermissions: input.extraPermissions ?? [],
    mfaEnrolled: before?.mfaEnrolled === true,
    revoked: false,
    grantedBy: input.identity.email,
    grantedAt: before?.grantedAt || new Date().toISOString(),
    lastReviewedAt: new Date().toISOString(),
    note: input.note ?? "",
  };
  const path = `adminAccounts/${input.uid}`;
  const receipt = `adminRoleOperations/${input.identity.uid}_${input.requestId}`;
  const audit = `adminAudit/role_${input.identity.uid}_${input.requestId}`;
  await adminAtomicDocuments([path, receipt, audit], docs => {
    if (docs[receipt]) {
      if (docs[receipt].signature !== JSON.stringify(record)) throw new AdminAccessError("Request already used. Refresh and retry.");
      return { patches: {}, result: null };
    }
    return { patches: { [path]: record, [receipt]: { signature: JSON.stringify(record) },
      [audit]: { actorUid: input.identity.uid, actorEmail: input.identity.email, role: input.identity.role,
        action: "role.change", target: input.uid, summary: input.note,
        before: JSON.stringify(docs[path] ?? {}), after: JSON.stringify(record), severity: "sensitive", createdAt: new Date().toISOString() } }, result: null };
  });
  await auditLog({
    actorUid: input.identity.uid,
    actorEmail: input.identity.email,
    role: input.identity.role,
    action: "role.change",
    target: input.email,
    summary: `${before ? "Updated" : "Provisioned"} admin ${input.email} as ${input.role}`,
    before: before ? { role: before.role, extraPermissions: before.extraPermissions } : "none",
    after: { role: record.role, extraPermissions: record.extraPermissions },
    ip: input.identity.ip,
    severity: "sensitive",
  });
  return mapAdmin(record);
}

export async function revokeAdmin(input: {
  identity: AdminIdentity;
  uid: string;
  approvalId?: string;
  reason: string;
  requestId: string;
}): Promise<void> {
  if (input.identity.role !== "super_admin" || input.uid === input.identity.uid) throw new AdminAccessError("Only Super Admin may revoke other roles.");
  const before = await getAdminAccount(input.uid);
  if (!before) throw new AdminAccessError("That admin account does not exist.", "not_found");
  if (isOwnerEmail(before.email)) throw new AdminAccessError("Owner access cannot be revoked.");
  await consumeApproval({
    identity: input.identity,
    approvalId: input.approvalId,
    action: "access.revoke",
    target: before.email,
  });
  const path = `adminAccounts/${input.uid}`;
  const receipt = `adminRoleOperations/${input.identity.uid}_${input.requestId}`;
  const audit = `adminAudit/role_${input.identity.uid}_${input.requestId}`;
  await adminAtomicDocuments([path, receipt, audit], docs => {
    if (docs[receipt]) {
      if (docs[receipt].target !== input.uid || docs[receipt].action !== "revoke") throw new AdminAccessError("Request already used.");
      return { patches: {}, result: null };
    }
    const after = { revoked: true, revokedBy: input.identity.email, revokedAt: new Date().toISOString() };
    return { patches: { [path]: after, [receipt]: { target: input.uid, action: "revoke" },
      [audit]: { actorUid: input.identity.uid, actorEmail: input.identity.email, role: input.identity.role,
        action: "access.revoke", target: input.uid, summary: input.reason,
        before: JSON.stringify(docs[path] ?? {}), after: JSON.stringify(after), severity: "sensitive", createdAt: new Date().toISOString() } }, result: null };
  });
  await auditLog({
    actorUid: input.identity.uid,
    actorEmail: input.identity.email,
    role: input.identity.role,
    action: "access.revoke",
    target: before.email,
    summary: `Revoked all admin access for ${before.email}`,
    before: { role: before.role, revoked: before.revoked },
    after: { revoked: true },
    ip: input.identity.ip,
    severity: "alert",
  });
}

export async function markAdminReviewed(input: {
  identity: AdminIdentity;
  uid: string;
}): Promise<void> {
  await adminSetDoc(`adminAccounts/${input.uid}`, { lastReviewedAt: new Date().toISOString() });
  await auditLog({
    actorUid: input.identity.uid,
    actorEmail: input.identity.email,
    role: input.identity.role,
    action: "access.reviewed",
    target: input.uid,
    summary: "Confirmed this admin's access is still appropriate",
    ip: input.identity.ip,
  });
}

export async function setAdminMfaEnrolled(uid: string, enrolled: boolean): Promise<void> {
  await adminSetDoc(`adminAccounts/${uid}`, { mfaEnrolled: enrolled });
}
