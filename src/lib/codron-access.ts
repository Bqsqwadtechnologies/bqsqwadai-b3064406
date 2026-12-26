/**
 * BQ-Codron workspace sharing: roles, permissions and validation (pure, shared
 * by the website and mirrored in the Android app's CodronAccess.kt).
 *
 * A workspace belongs to its owner. The owner (or an admin) can add people by
 * email, give each one a role, and assign whole teams: every active member of
 * an assigned team gets the team's role on the workspace. The team's AI can
 * then start tasks in workspaces assigned to its team.
 *
 * Billing: the workspace's running time and agent work are charged to the
 * workspace owner, as before. The owner can give each person a monthly credit
 * limit for the work they start.
 */

export type CodronRole = "owner" | "admin" | "editor" | "viewer";
export type CodronAssignableRole = Exclude<CodronRole, "owner">;
export const CODRON_ASSIGNABLE_ROLES: CodronAssignableRole[] = ["admin", "editor", "viewer"];

export const CODRON_ROLE_RANK: Record<CodronRole, number> = {
  viewer: 1,
  editor: 2,
  admin: 3,
  owner: 4,
};

export const CODRON_ROLE_LABEL: Record<CodronRole, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

export const CODRON_ROLE_DESCRIPTION: Record<CodronRole, string> = {
  owner: "Full control, including deleting the workspace.",
  admin: "Everything except deleting: people, teams, secrets, settings and GitHub.",
  editor: "Chat with BQ-Codron, edit code, run, preview and publish.",
  viewer: "See files, changes, versions and progress. Can't change anything.",
};

export type CodronPermission =
  | "view"
  | "chat"
  | "edit"
  | "run"
  | "publish"
  | "secrets"
  | "settings"
  | "accounts"
  | "manage_people"
  | "delete";

const MIN_ROLE: Record<CodronPermission, CodronRole> = {
  view: "viewer",
  chat: "editor",
  edit: "editor",
  run: "editor",
  publish: "editor",
  secrets: "admin",
  settings: "admin",
  accounts: "admin",
  manage_people: "admin",
  delete: "owner",
};

export function roleCan(role: CodronRole | null | undefined, permission: CodronPermission) {
  if (!role) return false;
  return CODRON_ROLE_RANK[role] >= CODRON_ROLE_RANK[MIN_ROLE[permission]];
}

/** Everything a role may do, for clients that hide controls they can't use. */
export function rolePermissions(role: CodronRole): CodronPermission[] {
  return (Object.keys(MIN_ROLE) as CodronPermission[]).filter((p) => roleCan(role, p));
}

/** Permission needed for each workspace action (website and app use the same list). */
export const CODRON_ACTION_PERMISSION: Record<string, CodronPermission> = {
  tree: "view",
  keepalive: "view",
  read: "view",
  changes: "view",
  site: "view",
  checkpoints: "view",
  search: "view",
  setup_log: "view",
  settings: "view",
  secrets: "view",
  console: "view",
  write: "edit",
  checkpoint: "edit",
  restore: "edit",
  install: "edit",
  lint: "edit",
  discard_file: "edit",
  keep_files: "edit",
  download_zip: "edit",
  run: "run",
  background: "run",
  preview: "run",
  stop: "run",
  run_tests: "run",
  problems: "run",
  audit: "run",
  screenshot: "run",
  publish: "publish",
  unpublish: "publish",
  site_rollback: "publish",
  site_seo_set: "publish",
  site_errors_clear: "publish",
  site_stats: "view",
  site_errors: "view",
  // A32: anyone with access can comment; resolve/delete rules live in codron-comments.ts.
  comments: "view",
  comment_add: "view",
  comment_resolve: "view",
  comment_delete: "view",
  secret_set: "secrets",
  secret_delete: "secrets",
  settings_set: "settings",
  github_import: "accounts",
  github_push: "accounts",
  // Two-way Git sync: linking uses the owner's own account; syncing is for editors.
  git_sync_get: "view",
  git_sync_connect: "accounts",
  git_sync_disconnect: "accounts",
  git_sync_auto: "accounts",
  git_sync_now: "edit",
  delete: "delete",
};

export function permissionForAction(action: string): CodronPermission {
  // Unknown actions need the highest permission, so new actions are safe by default.
  return CODRON_ACTION_PERMISSION[action] ?? "delete";
}

/** Agent tools that use the owner's connected accounts: only owners and admins get them. */
export const CODRON_OWNER_ONLY_TOOLS = [
  "github_import",
  "github_push",
  "connected_accounts",
  "request_account",
  "use_account",
] as const;

/** Team roles map onto workspace roles: the role the team was given is the ceiling. */
export function roleFromTeam(
  teamRole: "owner" | "admin" | "moderator" | "member" | "viewer",
  assigned: CodronAssignableRole,
): CodronRole {
  return teamRole === "viewer" ? "viewer" : assigned;
}

export function higherRole(a: CodronRole | null, b: CodronRole | null): CodronRole | null {
  if (!a) return b;
  if (!b) return a;
  return CODRON_ROLE_RANK[a] >= CODRON_ROLE_RANK[b] ? a : b;
}

export function isAssignableRole(v: unknown): v is CodronAssignableRole {
  return v === "admin" || v === "editor" || v === "viewer";
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export function normalizeEmail(raw: string): string | null {
  const e = String(raw ?? "")
    .trim()
    .toLowerCase();
  return EMAIL.test(e) && e.length <= 254 ? e : null;
}

/** Stable document key for an email invite (no raw email in the document id). */
export function emailKey(email: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < email.length; i++) {
    const c = email.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return `e${h1.toString(36)}${h2.toString(36)}`;
}

/** Monthly limit for work a person starts: null = no limit, otherwise 0–1,000,000 credits. */
export function normalizeSpendLimit(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(1_000_000, Math.round(n * 100) / 100);
}

export function monthKey(d = new Date()): string {
  return d.toISOString().slice(0, 7).replace("-", "");
}

export const CODRON_MAX_PEOPLE_PER_WORKSPACE = 50;
export const CODRON_MAX_TEAMS_PER_WORKSPACE = 10;

export type CodronActivityKind =
  | "member_added"
  | "member_role"
  | "member_removed"
  | "member_left"
  | "team_added"
  | "team_role"
  | "team_removed"
  | "task_started"
  | "team_task"
  | "published"
  | "unpublished"
  | "restored"
  | "secret_changed"
  | "settings_changed"
  | "renamed"
  | "file_undone";

/** Plain-language line for the activity feed. */
export function activityText(kind: CodronActivityKind, actor: string, detail = ""): string {
  const d = detail ? ` ${detail}` : "";
  switch (kind) {
    case "member_added":
      return `${actor} added${d}`;
    case "member_role":
      return `${actor} changed a role:${d}`;
    case "member_removed":
      return `${actor} removed${d}`;
    case "member_left":
      return `${actor} left the workspace`;
    case "team_added":
      return `${actor} gave team${d} access`;
    case "team_role":
      return `${actor} changed team access:${d}`;
    case "team_removed":
      return `${actor} removed team${d}`;
    case "task_started":
      return `${actor} started a task${d}`;
    case "team_task":
      return `Team AI started a task for ${actor}${d}`;
    case "published":
      return `${actor} published the site${d}`;
    case "unpublished":
      return `${actor} took the site offline`;
    case "restored":
      return `${actor} restored a version${d}`;
    case "secret_changed":
      return `${actor} changed a secret${d}`;
    case "settings_changed":
      return `${actor} updated project settings`;
    case "renamed":
      return `${actor} renamed the workspace${d}`;
    case "file_undone":
      return `${actor} undid the changes to${d}`;
  }
}

/**
 * Owner rule (26 Dec 2026): people never change project files by hand. Only
 * BQ-Codron edits files, so every change goes through the chat, is saved as a
 * version and can be reviewed. These actions are refused for every role,
 * owners included; the agent writes through its own tools on the server.
 */
export const CODRON_USERS_CAN_EDIT_FILES = false;
export const CODRON_AI_ONLY_ACTIONS: readonly string[] = ["write", "run", "background"];
export const CODRON_AI_ONLY_MESSAGE =
  "Only BQ-Codron changes files in a workspace. Ask in Chat and it will make the change for you.";

/** True when a person (not the agent) may call this workspace action. */
export function personMayCallAction(action: string): boolean {
  return CODRON_USERS_CAN_EDIT_FILES || !CODRON_AI_ONLY_ACTIONS.includes(action);
}
