/**
 * Unified admin role + permission catalogue (client-safe).
 *
 * Roles and permissions are declared here once and enforced *server-side* in
 * `admin-access.server.ts`. Adding a permission means adding it to this list
 * and to the roles that should hold it — no access check anywhere else in the
 * codebase needs rewriting.
 */

export const ADMIN_PERMISSIONS = [
  "users.read",
  "users.manage",
  "users.delete",
  "billing.read",
  "billing.manage",
  "billing.refund",
  "pricing.manage",
  "packages.manage",
  "announcements.manage",
  "analytics.read",
  "content.moderate",
  "training.manage",
  "curriculum.manage",
  "business.manage",
  "learning.manage",
  "learning.safety",
  "learning.certificates",
  "compliance.read",
  "support.tickets",
  "data.export",
  "admins.manage",
  "audit.read",
  "system.lockdown",
  "system.maintenance",
  "system.manage",
  "diagnostics.read",
  "support.credits",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const PERMISSION_LABEL: Record<AdminPermission, string> = {
  "users.read": "View user accounts",
  "users.manage": "Suspend / reactivate / adjust users",
  "users.delete": "Delete user accounts",
  "billing.read": "View billing and revenue",
  "billing.manage": "Manage credits and billing settings",
  "billing.refund": "Issue refunds and payouts",
  "pricing.manage": "Change prices",
  "packages.manage": "Manage credit packages and plans",
  "announcements.manage": "Broadcast announcements",
  "analytics.read": "View platform analytics",
  "content.moderate": "Moderate content",
  "training.manage": "Manage AI training data",
  "curriculum.manage": "Manage curricula and learning content",
  "business.manage": "Manage Business Plan accounts",
  "learning.manage": "Manage BQ Sqwad Learning plans, schools, classrooms",
  "learning.safety": "Review child-safety flags",
  "learning.certificates": "Manage certificates",
  "compliance.read": "Generate compliance reports",
  "support.tickets": "Handle support tickets",
  "data.export": "Export data",
  "admins.manage": "Manage admins, roles and permissions",
  "audit.read": "Read the immutable audit log",
  "system.lockdown": "Activate / deactivate emergency lockdown",
  "system.maintenance": "Toggle maintenance mode",
  "system.manage": "Manage branding and global application configuration",
  "diagnostics.read": "Read sanitized diagnostics and catalog checks",
  "support.credits": "Correct account credits with reason and audit",
};

export const ADMIN_ROLES = [
  "super_admin",
  "platform_admin",
  "finance_admin",
  "support_admin",
  "content_admin",
  "operations_admin",
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ROLE_LABEL: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  platform_admin: "Admin",
  finance_admin: "Billing Support",
  support_admin: "Support Agent / Customer Care",
  content_admin: "Editor / Content Manager",
  operations_admin: "Diagnostics / Operations",
};

export const ROLE_DESCRIPTION: Record<AdminRole, string> = {
  super_admin: "Full platform access, including managing other admins.",
  platform_admin: "Day-to-day operations: pricing, packages, users, moderation, analytics.",
  finance_admin: "Billing, refunds, revenue and payouts. No access to user conversations.",
  support_admin: "Account support and tickets, limited to what a fix requires.",
  content_admin: "AI training data, curricula and knowledge uploads. No billing, no PII.",
  operations_admin: "Sanitized diagnostics, catalog health and incident triage. No billing changes or role management.",
};

/** Super Admin is intentionally not listed: it holds every permission. */
export const ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  super_admin: [...ADMIN_PERMISSIONS],
  platform_admin: [
    "support.tickets",
    "diagnostics.read",
    "system.manage",
    "users.read",
    "users.manage",
    "billing.read",
    "pricing.manage",
    "packages.manage",
    "announcements.manage",
    "analytics.read",
    "content.moderate",
    "business.manage",
    "learning.manage",
    "learning.safety",
    "learning.certificates",
    "support.tickets",
    "audit.read",
    "system.lockdown",
    "system.maintenance",
  ],
  finance_admin: [
    "users.read",
    "support.tickets",
    "diagnostics.read",
    "billing.read",
    "billing.refund",
    "pricing.manage",
    "packages.manage",
    "analytics.read",
  ],
  support_admin: ["users.read", "support.tickets", "diagnostics.read"],
  content_admin: [
    "announcements.manage",
    "training.manage",
    "curriculum.manage",
    "content.moderate",
    "learning.certificates",
  ],
  operations_admin: ["users.read", "support.tickets", "diagnostics.read"],
};

/** Fields a role is allowed to receive when reading a user record. */
export const ROLE_USER_FIELDS: Record<AdminRole, "all" | string[]> = {
  super_admin: "all",
  platform_admin: "all",
  finance_admin: ["uid", "userId", "email", "subscriptionPlan", "credits", "subCredits"],
  support_admin: ["uid", "userId", "email", "fullName", "subscriptionPlan", "suspended", "credits"],
  content_admin: ["uid", "userId"],
  operations_admin: ["uid", "userId", "subscriptionPlan", "suspended"],
};

/**
 * Actions that page the Super Admin in real time and, where marked, require a
 * second admin's approval before they execute (four-eyes principle).
 */
export const SENSITIVE_ACTIONS = [
  "pricing.change",
  "refund.issue",
  "role.change",
  "data.export",
  "account.suspend",
  "account.delete",
  "business.delete",
  "access.revoke",
  "bulk.suspend",
  "security.config",
  "passkey.manage",
  "system.lockdown",
  "system.maintenance",
] as const;

export type SensitiveAction = (typeof SENSITIVE_ACTIONS)[number];

/**
 * Two-admin approval is reserved for destructive account/business deletion.
 * Configuration changes (security config, maintenance, access revoke) are
 * audited but no longer require a second admin — the platform currently has a
 * single authorized owner, so those gates blocked all routine administration.
 */
export const FOUR_EYES_ACTIONS: SensitiveAction[] = [
  "account.delete",
  "business.delete",
  "bulk.suspend",
];


/**
 * Actions requiring Step-Up authentication (WebAuthn/Passkey or fresh TOTP)
 * within the last 5 minutes.
 */
/**
 * Step-up (passkey / emailed code / security question) is reserved for
 * IRREVERSIBLE, destructive operations only. Routine administrative changes
 * (pricing, roles, security config, maintenance, agent training) are protected
 * by normal authentication + role authorization + audit logging instead — the
 * extra prompt on every ordinary save was blocking day-to-day admin work.
 */
export const STEP_UP_ACTIONS: (SensitiveAction | AdminPermission)[] = [
  "account.delete",
  "business.delete",
];


export const STEP_UP_MINUTES = 5;

export function roleHasPermission(role: AdminRole, permission: AdminPermission): boolean {
  if (permission === "admins.manage") return role === "super_admin";
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

/** Extra grants never permit delegation of the owner's role-management power. */
export function hasAdminPermission(role: AdminRole, extras: readonly AdminPermission[], permission: AdminPermission): boolean {
  if (permission === "admins.manage") return role === "super_admin";
  return roleHasPermission(role, permission) || extras.includes(permission);
}

/** Idle timeout for admin sessions — far stricter than a regular user session. */
export const ADMIN_SESSION_IDLE_MINUTES = 30;
/** Failed admin sign-in attempts allowed per IP per window before lockout. */
export const ADMIN_LOGIN_MAX_FAILURES = 5;
export const ADMIN_LOGIN_WINDOW_MINUTES = 15;
/** Bulk admin actions are capped per request to limit blast radius. */
export const ADMIN_BULK_LIMIT = 25;
/** Access review cadence surfaced to the Super Admin. */
export const ACCESS_REVIEW_DAYS = 90;
