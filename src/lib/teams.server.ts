/**
 * Team workspace engine — server only.
 *
 * All AI usage in a team is billed to the team credit pool.
 * Personal free credits and personal balances are never used for team AI.
 * Username is unique and claimed transactionally via teamUsernames/{username}.
 */
import {
  adminDeleteDoc,
  adminGetDoc,
  adminListDocs,
  adminQuery,
  adminSetDoc,
  adminUpdateAtomic,
  type VerifiedUser,
} from "@/lib/firebase-admin.server";
import { newId } from "@/lib/business.server";
import {
  TEAM_ROLE_RANK,
  RECOMMENDED_TEAM_USERNAME,
  RESERVED_TEAM_USERNAMES,
  type Team,
  type TeamInvite,
  type TeamMember,
  type TeamMemberRole,
  type TeamMemory,
  type TeamMessage,
  type TeamProject,
  type TeamSummary,
  type TeamVisibility,
  type TeamPlanItem,
  type TeamTaskItem,
} from "@/lib/teams";

type Row = Record<string, unknown>;
const str = (v: unknown, f = "") => (v === undefined || v === null ? f : String(v));
const num = (v: unknown, f = 0) => (Number.isFinite(Number(v)) ? Number(v) : f);
const bool = (v: unknown, f = false) => (typeof v === "boolean" ? v : f);
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x)) : []);
const now = () => new Date().toISOString();

export class TeamAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TeamAccessError";
  }
}

function normalizeUsername(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]/g, "")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

function toTeam(row: Row, id: string): Team {
  return {
    id,
    name: str(row.name),
    username: str(row.username),
    logoUrl: row.logoUrl ? str(row.logoUrl) : null,
    themeColor: (["blue", "indigo", "violet", "cyan"].includes(str(row.themeColor)) ? str(row.themeColor) : "blue") as Team["themeColor"],
    visibility: (str(row.visibility, "private") as TeamVisibility) || "private",
    ownerUid: str(row.ownerUid),
    creditPoolId: str(row.creditPoolId, id),
    memberCount: num(row.memberCount),
    projectCount: num(row.projectCount),
    description: str(row.description),
    memberMessagePriceCredits: num(row.memberMessagePriceCredits),
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
  };
}

function toMember(row: Row, teamId: string, uid: string): TeamMember {
  return {
    uid,
    teamId,
    role: (str(row.role, "member") as TeamMemberRole) || "member",
    displayName: str(row.displayName, "Member"),
    photoUrl: row.photoUrl ? str(row.photoUrl) : null,
    email: row.email ? str(row.email).toLowerCase() : null,
    status: (str(row.status, "active") as TeamMember["status"]) || "active",
    tags: list(row.tags),
    joinedAt: str(row.joinedAt),
    spendLimitCredits:
      row.spendLimitCredits === null || row.spendLimitCredits === undefined
        ? null
        : num(row.spendLimitCredits),
  };
}

function toProject(row: Row, teamId: string, id: string): TeamProject {
  return {
    id,
    teamId,
    name: str(row.name),
    description: str(row.description),
    createdBy: str(row.createdBy),
    lastMessageAt: row.lastMessageAt ? str(row.lastMessageAt) : null,
    archived: bool(row.archived),
    createdAt: str(row.createdAt),
  };
}

function toMessage(row: Row, teamId: string, projectId: string, id: string): TeamMessage {
  const author = str(row.authorUid);
  return {
    id,
    teamId,
    projectId,
    authorUid: author === "ai" ? "ai" : author,
    authorName: str(row.authorName),
    text: str(row.text),
    attachments: Array.isArray(row.attachments)
      ? (row.attachments as Array<Record<string, unknown>>).map((a) => ({
          id: str(a.id),
          name: str(a.name),
          mimeType: str(a.mimeType),
          url: str(a.url),
          size: a.size !== undefined ? num(a.size) : undefined,
          ...(a.durationSec !== undefined ? { durationSec: num(a.durationSec) } : {}),
        }))
      : [],
    createdAt: str(row.createdAt),
    tokenUsage: row.tokenUsage && typeof row.tokenUsage === "object"
      ? {
          inputTokens: num((row.tokenUsage as Row).inputTokens),
          cachedInputTokens: num((row.tokenUsage as Row).cachedInputTokens),
          outputTokens: num((row.tokenUsage as Row).outputTokens),
        }
      : undefined,
    credits: row.credits !== undefined ? num(row.credits) : undefined,
    creditsCharged: row.creditsCharged !== undefined ? num(row.creditsCharged) : undefined,
    sources: Array.isArray(row.sources)
      ? (row.sources as Array<Record<string, unknown>>).map((s) => ({
          title: str(s.title),
          url: str(s.url),
          domain: s.domain ? str(s.domain) : undefined,
        }))
      : undefined,
  };
}

function toMemory(row: Row, teamId: string, id: string): TeamMemory {
  return {
    id,
    teamId,
    title: str(row.title),
    text: str(row.text),
    createdBy: str(row.createdBy),
    createdAt: str(row.createdAt),
  };
}

/* -------------------------------------------------------------------------- */
/* Access helpers                                                              */
/* -------------------------------------------------------------------------- */

export async function updateTeamBranding(
  user: VerifiedUser,
  teamId: string,
  input: { logoUrl?: string; themeColor?: Team["themeColor"] },
): Promise<Team> {
  const { team } = await requireTeamMember(user, teamId, "admin");
  const patch: Row = { updatedAt: now() };
  if (input.logoUrl !== undefined) {
    const value = String(input.logoUrl || "").trim();
    if (value && !/^https:\/\//i.test(value)) throw new TeamAccessError("Team logo must use an HTTPS URL.");
    patch.logoUrl = value.slice(0, 1000);
  }
  if (input.themeColor !== undefined) {
    if (!["blue", "indigo", "violet", "cyan"].includes(input.themeColor)) throw new TeamAccessError("That team theme is not supported.");
    patch.themeColor = input.themeColor;
  }
  await adminSetDoc("teams/" + teamId, patch as never, true);
  return (await getTeam(teamId)) || team;
}

export async function getTeam(teamId: string): Promise<Team | null> {
  const doc = await adminGetDoc(`teams/${teamId}`);
  if (!doc) return null;
  return toTeam(doc, teamId);
}

export async function getTeamByUsername(username: string): Promise<Team | null> {
  const handle = normalizeUsername(username);
  if (!handle) return null;
  const map = await adminGetDoc(`teamUsernames/${handle}`);
  if (!map?.teamId) return null;
  return getTeam(str(map.teamId));
}

export async function getMember(teamId: string, uid: string): Promise<TeamMember | null> {
  const doc = await adminGetDoc(`teams/${teamId}/members/${uid}`);
  if (!doc) return null;
  return toMember(doc, teamId, uid);
}

export async function requireTeamMember(
  user: VerifiedUser,
  teamId: string,
  minRole: TeamMemberRole = "viewer",
): Promise<{ team: Team; member: TeamMember }> {
  const team = await getTeam(teamId);
  if (!team) throw new TeamAccessError("That team does not exist.");
  const member = await getMember(teamId, user.uid);
  if (!member || member.status !== "active") {
    throw new TeamAccessError("You are not an active member of this team.");
  }
  const actualRank = TEAM_ROLE_RANK[member.role];
  if (actualRank === undefined || actualRank < TEAM_ROLE_RANK[minRole]) {
    throw new TeamAccessError("Your role in this team does not allow that action.");
  }
  return { team, member };
}

/* -------------------------------------------------------------------------- */
/* Create + username uniqueness                                                */
/* -------------------------------------------------------------------------- */

export async function checkTeamUsername(raw: string): Promise<{ username: string; available: boolean; suggestions: string[] }> {
  const username = normalizeUsername(raw);
  if (username.length < 3) return { username, available: false, suggestions: [] };
  const reserved = RESERVED_TEAM_USERNAMES.has(username);
  const current = reserved ? null : await adminGetDoc(`teamUsernames/${username}`);
  const available = !reserved && !current?.teamId;
  const base = username.slice(0, 26) || "team";
  const candidates = [`${base}_team`, `${base}_2`, `${base}_3`, `${base}_hq`, `${base}_${newId().slice(0, 4).toLowerCase()}`];
  const suggestions: string[] = [];
  for (const candidate of candidates) {
    if (suggestions.length >= 4) break;
    if (candidate.length < 3 || RESERVED_TEAM_USERNAMES.has(candidate)) continue;
    const doc = await adminGetDoc(`teamUsernames/${candidate}`);
    if (!doc?.teamId) suggestions.push(candidate);
  }
  return { username, available, suggestions };
}

export async function createTeam(
  user: VerifiedUser,
  input: {
    name: string;
    username: string;
    visibility?: TeamVisibility;
    description?: string;
    logoUrl?: string | null;
    themeColor?: Team["themeColor"];
  },
): Promise<Team> {
  const name = input.name.trim().slice(0, 80);
  if (name.length < 2) throw new TeamAccessError("Team name must be at least 2 characters.");

  const username = normalizeUsername(input.username);
  if (username.length < 3) throw new TeamAccessError("Username must be at least 3 characters.");
  if (RESERVED_TEAM_USERNAMES.has(username) && !user.isAdmin) {
    throw new TeamAccessError("That username is reserved.");
  }

  const teamId = newId();
  const creditPoolId = teamId;
  const ts = now();

  // Claim username transactionally (exists:false on teamUsernames/{username}).
  try {
    await adminUpdateAtomic(`teamUsernames/${username}`, (current) => {
      if (current?.teamId) throw new TeamAccessError("That username is already taken.");
      return {
        patch: { teamId, claimedAt: ts, claimedBy: user.uid },
        result: true,
      };
    });
  } catch (error) {
    if (error instanceof TeamAccessError) throw error;
    // Race: another create claimed it first.
    throw new TeamAccessError("That username is already taken.");
  }

  const teamRecord = {
    name,
    username,
    logoUrl: /^https:\/\//i.test(String(input.logoUrl || "")) ? String(input.logoUrl).slice(0, 1000) : "",
    themeColor: (["blue", "indigo", "violet", "cyan"].includes(String(input.themeColor)) ? input.themeColor : "blue"),
    visibility: input.visibility === "public" ? "public" : "private",
    ownerUid: user.uid,
    creditPoolId,
    memberCount: 1,
    projectCount: 0,
    description: (input.description ?? "").slice(0, 500),
    createdAt: ts,
    updatedAt: ts,
  };
  await adminSetDoc(`teams/${teamId}`, teamRecord as never, false);

  await adminSetDoc(
    `teams/${teamId}/members/${user.uid}`,
    {
      role: "owner",
      displayName: user.name ?? user.email ?? "Owner",
      photoUrl: user.picture ?? "",
      email: (user.email ?? "").toLowerCase(),
      status: "active",
      tags: [],
      joinedAt: ts,
      spendLimitCredits: null,
    } as never,
    false,
  );

  // Seed team credit pool (zero until admin tops up).
  await adminSetDoc(
    `teamCreditPools/${creditPoolId}`,
    {
      teamId,
      balance: 0,
      lifetimeGranted: 0,
      lifetimeSpent: 0,
      updatedAt: ts,
    } as never,
    false,
  );

  // Default project so the team has a chat room immediately.
  const projectId = newId();
  await adminSetDoc(
    `teams/${teamId}/projects/${projectId}`,
    {
      name: "General",
      description: "Main team chat",
      createdBy: user.uid,
      lastMessageAt: "",
      archived: false,
      createdAt: ts,
    } as never,
    false,
  );
  await adminSetDoc(`teams/${teamId}`, { projectCount: 1, updatedAt: ts } as never);

  return toTeam({ ...teamRecord, projectCount: 1 }, teamId);
}

/* -------------------------------------------------------------------------- */
/* Discovery + join                                                            */
/* -------------------------------------------------------------------------- */

export async function searchTeams(
  query: string,
  viewerUid?: string,
): Promise<TeamSummary[]> {
  const q = query.trim().toLowerCase();
  if (!q) {
    // Recommend public teams + White team when list is empty-ish.
    const publicTeams = await adminQuery({
      from: [{ collectionId: "teams" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "visibility" },
          op: "EQUAL",
          value: { stringValue: "public" },
        },
      },
      limit: 40,
    } as never);
    const summaries = publicTeams.map((r) => ({
      id: str(r.id),
      name: str(r.name),
      username: str(r.username),
      logoUrl: r.logoUrl ? str(r.logoUrl) : null,
      themeColor: (["blue", "indigo", "violet", "cyan"].includes(str(r.themeColor)) ? str(r.themeColor) : "blue") as Team["themeColor"],
      visibility: "public" as const,
      memberCount: num(r.memberCount),
      projectCount: num(r.projectCount),
      description: str(r.description),
    }));
    // Always surface recommended team first when present.
    summaries.sort((a, b) => {
      if (a.username === RECOMMENDED_TEAM_USERNAME) return -1;
      if (b.username === RECOMMENDED_TEAM_USERNAME) return 1;
      return a.name.localeCompare(b.name);
    });
    return summaries;
  }

  // Exact username match: private teams are hidden unless viewer is active member.
  const exact = await getTeamByUsername(q);
  if (exact) {
    if (exact.visibility === "private") {
      const isMember = viewerUid ? await getMember(exact.id, viewerUid) : null;
      if (!isMember || isMember.status !== "active") {
        return [];
      }
    }
    return [
      {
        id: exact.id,
        name: exact.name,
        username: exact.username,
        logoUrl: exact.logoUrl,
        themeColor: exact.themeColor,
        visibility: exact.visibility,
        memberCount: exact.memberCount,
        projectCount: exact.projectCount,
        description: exact.description,
      },
    ];
  }

  const publicTeams = await adminQuery({
    from: [{ collectionId: "teams" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "visibility" },
        op: "EQUAL",
        value: { stringValue: "public" },
      },
    },
    limit: 80,
  } as never);

  return publicTeams
    .filter((r) => {
      const name = str(r.name).toLowerCase();
      const username = str(r.username).toLowerCase();
      return name.includes(q) || username.includes(q);
    })
    .map((r) => ({
      id: str(r.id),
      name: str(r.name),
      username: str(r.username),
      logoUrl: r.logoUrl ? str(r.logoUrl) : null,
      themeColor: (["blue", "indigo", "violet", "cyan"].includes(str(r.themeColor)) ? str(r.themeColor) : "blue") as Team["themeColor"],
      visibility: "public" as const,
      memberCount: num(r.memberCount),
      projectCount: num(r.projectCount),
      description: str(r.description),
    }))
    .slice(0, 30);
}

export async function joinTeam(
  user: VerifiedUser,
  teamId: string,
): Promise<{ team: Team; member: TeamMember; pending: boolean }> {
  const team = await getTeam(teamId);
  if (!team) throw new TeamAccessError("That team does not exist.");

  const existing = await getMember(teamId, user.uid);
  if (existing?.status === "active") {
    return { team, member: existing, pending: false };
  }

  const ts = now();
  const displayName = user.name ?? user.email ?? "Member";
  const photoUrl = user.picture ?? "";
  const email = (user.email ?? "").toLowerCase();


  const isPublic = team.visibility === "public";
  const initialStatus = isPublic ? "active" : "pending";

  await adminSetDoc(
    `teams/${teamId}/members/${user.uid}`,
    {
      role: "member",
      displayName,
      photoUrl,
      email,
      status: initialStatus,
      tags: [],
      joinedAt: ts,
      spendLimitCredits: null,
    } as never,
    true,
  );

  if (isPublic) {
    await adminUpdateAtomic(`teams/${teamId}`, (current) => {
      if (!current) return { patch: {}, result: false };
      return {
        patch: { memberCount: num(current.memberCount) + 1, updatedAt: ts },
        result: true,
      };
    });
  }

  const member = await getMember(teamId, user.uid);
  return { team, member: member!, pending: !isPublic };
}

export async function approveMember(
  actor: VerifiedUser,
  teamId: string,
  targetUid: string,
): Promise<void> {
  await requireTeamMember(actor, teamId, "admin");
  const ts = now();
  // The status transition is the idempotency gate: only one concurrent
  // approval can move pending -> active and increment the team count.
  const activation = await adminUpdateAtomic(
    `teams/${teamId}/members/${targetUid}`,
    (current) => {
      if (!current || current.status !== "pending") {
        return { patch: {}, result: false };
      }
      return {
        patch: { status: "active", joinedAt: ts },
        result: true,
      };
    },
  );
  if (!activation) {
    throw new TeamAccessError("No pending join request for that member.");
  }
  await adminUpdateAtomic(`teams/${teamId}`, (current) => {
    if (!current) throw new TeamAccessError("That team does not exist.");
    return {
      patch: {
        memberCount: num(current.memberCount) + 1,
        updatedAt: ts,
      },
      result: true,
    };
  });
}

export async function setTeamMemberSpendLimit(
  actor: VerifiedUser,
  teamId: string,
  targetUid: string,
  limitCredits: number | null,
): Promise<void> {
  await requireTeamMember(actor, teamId, "admin");
  if (!targetUid || targetUid.length > 160) throw new TeamAccessError("Invalid member reference.");
  if (limitCredits !== null && (!Number.isFinite(limitCredits) || limitCredits < 0 || limitCredits > 1000000000)) {
    throw new TeamAccessError("Enter a valid monthly spend limit.");
  }
  const target = await getMember(teamId, targetUid);
  if (!target || target.status !== "active") throw new TeamAccessError("Active team member not found.");
  if (target.role === "owner" && actor.uid !== targetUid) {
    throw new TeamAccessError("The team owner's spend limit cannot be changed by another member.");
  }
  await adminSetDoc(`teams/${teamId}/members/${targetUid}`, {
    spendLimitCredits: limitCredits,
    spendLimitUpdatedAt: now(),
    spendLimitUpdatedBy: actor.uid,
  } as never);
}

export async function setTeamMemberMessagePrice(
  user: VerifiedUser,
  teamId: string,
  priceCredits: number,
): Promise<number> {
  const { team, member } = await requireTeamMember(user, teamId, "admin");
  if (member.role !== "owner" && member.role !== "admin") {
    throw new TeamAccessError("Only team owners and admins can change message pricing.");
  }
  if (!Number.isFinite(priceCredits) || priceCredits < 0 || priceCredits > 1000000) {
    throw new TeamAccessError("Enter a valid message price of zero or more credits.");
  }
  const price = Math.round(priceCredits * 10000000) / 10000000;
  await adminSetDoc(`teams/${teamId}`, {
    memberMessagePriceCredits: price,
    updatedAt: now(),
  } as never);
  return price;
}

export function clampTeamMemberLimit(limit = 500): number {
  return Math.max(1, Math.min(500, Math.floor(Number(limit) || 500)));
}

export async function listMembers(teamId: string, limit = 500): Promise<TeamMember[]> {
  const safeLimit = clampTeamMemberLimit(limit);
  const rows = await adminListDocs(`teams/${teamId}/members`);
  return rows
    .map((r) => toMember(r, teamId, str(r.id)))
    .filter((m) => m.status === "active" || m.status === "pending")
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .slice(0, safeLimit);
}

/* -------------------------------------------------------------------------- */
/* Projects + messages                                                         */
/* -------------------------------------------------------------------------- */

export async function listProjects(teamId: string): Promise<TeamProject[]> {
  const rows = await adminListDocs(`teams/${teamId}/projects`);
  return rows
    .map((r) => toProject(r, teamId, str(r.id)))
    .filter((p) => !p.archived)
    .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));
}

export async function createProject(
  user: VerifiedUser,
  teamId: string,
  input: { name: string; description?: string },
): Promise<TeamProject> {
  await requireTeamMember(user, teamId, "member");
  const id = newId();
  const ts = now();
  const record = {
    name: input.name.trim().slice(0, 80) || "Untitled project",
    description: (input.description ?? "").slice(0, 500),
    createdBy: user.uid,
    lastMessageAt: "",
    archived: false,
    createdAt: ts,
  };
  await adminSetDoc(`teams/${teamId}/projects/${id}`, record as never, false);
  const team = await getTeam(teamId);
  if (team) {
    await adminSetDoc(`teams/${teamId}`, {
      projectCount: team.projectCount + 1,
      updatedAt: ts,
    } as never);
  }
  return toProject(record, teamId, id);
}

export async function listMessages(
  teamId: string,
  projectId: string,
  limit = 30,
): Promise<TeamMessage[]> {
  // Lightweight page: newest first, then reverse for UI chronological order.
  const rows = await adminListDocs(`teams/${teamId}/projects/${projectId}/messages`);
  return rows
    .map((r) => toMessage(r, teamId, projectId, str(r.id)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .reverse();
}

export async function postMessage(
  user: VerifiedUser,
  teamId: string,
  projectId: string,
  input: {
    text: string;
    attachments?: TeamMessage["attachments"];
    creditsCharged?: number;
  },
): Promise<TeamMessage> {
  const { member } = await requireTeamMember(user, teamId, "member");
  const id = newId();
  const ts = now();
  const record = {
    authorUid: user.uid,
    authorName: member.displayName,
    text: input.text.slice(0, 20_000),
    attachments: input.attachments ?? [],
    createdAt: ts,
    creditsCharged: Math.max(0, Number(input.creditsCharged) || 0),
  };
  await adminSetDoc(`teams/${teamId}/projects/${projectId}/messages/${id}`, record as never, false);
  await adminSetDoc(`teams/${teamId}/projects/${projectId}`, {
    lastMessageAt: ts,
  } as never);
  return toMessage(record, teamId, projectId, id);
}

export async function deleteTeamMessage(teamId: string, projectId: string, messageId: string): Promise<void> {
  await adminDeleteDoc(`teams/${teamId}/projects/${projectId}/messages/${messageId}`);
}

export async function postAiMessage(
  teamId: string,
  projectId: string,
  input: {
    text: string;
    authorName?: string;
    tokenUsage?: TeamMessage["tokenUsage"];
    credits?: number;
    sources?: TeamMessage["sources"];
  },
): Promise<TeamMessage> {
  const id = newId();
  const ts = now();
  const record = {
    authorUid: "ai",
    authorName: input.authorName ?? "BQ Sqwad AI",
    text: input.text,
    attachments: [],
    createdAt: ts,
    ...(input.tokenUsage ? { tokenUsage: input.tokenUsage } : {}),
    ...(input.credits !== undefined ? { credits: input.credits } : {}),
    ...(input.sources ? { sources: input.sources } : {}),
  };
  await adminSetDoc(`teams/${teamId}/projects/${projectId}/messages/${id}`, record as never, false);
  await adminSetDoc(`teams/${teamId}/projects/${projectId}`, {
    lastMessageAt: ts,
  } as never);
  return toMessage(record, teamId, projectId, id);
}

/* -------------------------------------------------------------------------- */
/* Memory                                                                      */
/* -------------------------------------------------------------------------- */

export async function listTeamMemory(teamId: string): Promise<TeamMemory[]> {
  const rows = await adminListDocs(`teams/${teamId}/memory`);
  return rows
    .map((r) => toMemory(r, teamId, str(r.id)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addTeamMemory(
  user: VerifiedUser,
  teamId: string,
  input: { title: string; text: string },
): Promise<TeamMemory> {
  await requireTeamMember(user, teamId, "admin");
  const id = newId();
  const ts = now();
  const record = {
    title: input.title.slice(0, 120),
    text: input.text.slice(0, 10_000),
    createdBy: user.uid,
    createdAt: ts,
  };
  await adminSetDoc(`teams/${teamId}/memory/${id}`, record as never, false);
  return toMemory(record, teamId, id);
}

export async function updateTeamMemory(
  user: VerifiedUser,
  teamId: string,
  memoryId: string,
  input: { title: string; text: string },
): Promise<TeamMemory> {
  await requireTeamMember(user, teamId, "admin");
  if (!memoryId || memoryId.length > 160) throw new TeamAccessError("Invalid memory reference.");
  const path = `teams/${teamId}/memory/${memoryId}`;
  const existing = await adminGetDoc(path);
  if (!existing) throw new TeamAccessError("Team memory not found.");
  const record = {
    title: input.title.trim().slice(0, 120),
    text: input.text.trim().slice(0, 10_000),
    createdBy: str(existing.createdBy, user.uid),
    createdAt: str(existing.createdAt, now()),
    updatedAt: now(),
    updatedBy: user.uid,
  };
  if (!record.title || !record.text) throw new TeamAccessError("Memory title and content are required.");
  await adminSetDoc(path, record as never);
  return toMemory(record, teamId, memoryId);
}

export async function deleteTeamMemory(
  user: VerifiedUser,
  teamId: string,
  memoryId: string,
): Promise<void> {
  await requireTeamMember(user, teamId, "admin");
  if (!memoryId || memoryId.length > 160) throw new TeamAccessError("Invalid memory reference.");
  await adminDeleteDoc(`teams/${teamId}/memory/${memoryId}`);
}

/* -------------------------------------------------------------------------- */
/* Team credit pool                                                            */
/* -------------------------------------------------------------------------- */

export async function getTeamCreditBalance(teamId: string): Promise<number> {
  const team = await getTeam(teamId);
  if (!team) return 0;
  const pool = await adminGetDoc(`teamCreditPools/${team.creditPoolId}`);
  return num(pool?.balance);
}

export async function ensureTeamHasCredits(teamId: string): Promise<void> {
  const balance = await getTeamCreditBalance(teamId);
  if (balance <= 0) {
    throw new TeamAccessError(
      "This team has no credits. Ask an admin to add credits, or continue in your personal chat.",
    );
  }
}

/** Debit team pool after a successful AI response. Never touches personal balances. */
export async function debitTeamCredits(
  teamId: string,
  amount: number,
  meta: { uid: string; requestId: string },
): Promise<number> {
  if (!(amount > 0)) return await getTeamCreditBalance(teamId);
  if (!Number.isFinite(amount) || amount < 0) throw new TeamAccessError("Invalid team usage amount.");
  const team = await getTeam(teamId);
  if (!team) throw new TeamAccessError("That team does not exist.");

  const member = await getMember(teamId, meta.uid);
  if (!member || member.status !== "active") throw new TeamAccessError("Active team membership is required.");
  const limit = member.spendLimitCredits;
  const ym = new Date().toISOString().slice(0, 7).replace("-", "");
  const usagePath = `teams/${teamId}/usage/${ym}_${meta.uid}`;
  const ts = now();

  // Reserve the member's monthly allowance atomically before touching the
  // shared team wallet, so concurrent requests cannot exceed their limit.
  await adminUpdateAtomic(usagePath, (current) => {
    const spent = num(current?.credits);
    if (limit !== null && spent + amount > limit + 1e-9) {
      throw new TeamAccessError("Your monthly team spending limit has been reached. Ask a team admin to adjust it.");
    }
    return {
      patch: {
        credits: Number((spent + amount).toFixed(7)),
        tokens: num(current?.tokens),
        updatedAt: ts,
      },
      result: true,
    };
  });

  try {
    return await adminUpdateAtomic(`teamCreditPools/${team.creditPoolId}`, (current) => {
      const balance = num(current?.balance);
      if (balance < amount) {
        throw new TeamAccessError(
          "This team has no credits. Ask an admin to add credits, or continue in your personal chat.",
        );
      }
      return {
        patch: {
          balance: Number((balance - amount).toFixed(7)),
          lifetimeSpent: num(current?.lifetimeSpent) + amount,
          updatedAt: ts,
        },
        result: Number((balance - amount).toFixed(7)),
      };
    });
  } catch (error) {
    // Restore the allowance reservation if the team wallet debit failed.
    await adminUpdateAtomic(usagePath, (current) => ({
      patch: {
        credits: Math.max(0, Number((num(current?.credits) - amount).toFixed(7))),
        tokens: num(current?.tokens),
        updatedAt: now(),
      },
      result: true,
    })).catch(() => undefined);
    throw error;
  }
}

export async function listMyTeams(user: VerifiedUser): Promise<TeamSummary[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "teams" }],
    limit: 200,
  } as never);
  // Membership is under subcollections; we approximate by checking owner + a member scan for small sets.
  // For production scale, maintain users/{uid}/teamMemberships/{teamId} index.
  const out: TeamSummary[] = [];
  for (const row of rows) {
    const teamId = str(row.id);
    const member = await getMember(teamId, user.uid);
    if (member && (member.status === "active" || member.status === "pending")) {
      out.push({
        id: teamId,
        name: str(row.name),
        username: str(row.username),
        logoUrl: row.logoUrl ? str(row.logoUrl) : null,
        themeColor: (["blue", "indigo", "violet", "cyan"].includes(str(row.themeColor)) ? str(row.themeColor) : "blue") as Team["themeColor"],
        visibility: (str(row.visibility, "private") as TeamVisibility) || "private",
        memberCount: num(row.memberCount),
        projectCount: num(row.projectCount),
        description: str(row.description),
        myRole: member.role,
        myStatus: member.status,
      });
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}


export async function setTeamMemberRole(
  actor: VerifiedUser,
  teamId: string,
  targetUid: string,
  role: "moderator" | "admin" | "member",
): Promise<void> {
  await requireTeamMember(actor, teamId, "admin");
  if (!targetUid || targetUid.length > 160) throw new TeamAccessError("Invalid member reference.");
  if (!["moderator", "admin", "member"].includes(role)) {
    throw new TeamAccessError("Role must be moderator, admin, or member.");
  }
  const target = await getMember(teamId, targetUid);
  if (!target || target.status !== "active") throw new TeamAccessError("Active team member not found.");
  if (target.role === "owner") throw new TeamAccessError("The owner's role cannot be modified.");

  const ts = now();
  await adminSetDoc(`teams/${teamId}/members/${targetUid}`, {
    role,
    roleUpdatedAt: ts,
    roleUpdatedBy: actor.uid,
  } as never, true);
}


// ==========================================
// Team Tasks & Credit Pool Topup Operations
// ==========================================

export interface TeamTask {
  id: string;
  title: string;
  description?: string;
  assignedTo?: string;
  assignedToName?: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "todo" | "in_progress" | "done";
  projectId?: string;
  createdAt: string;
  createdBy: string;
  createdByName?: string;
}

export async function listTeamTasks(actor: VerifiedUser, teamId: string): Promise<TeamTask[]> {
  await requireTeamMember(actor, teamId, "viewer");
  const raw = await adminListDocs(`teams/${teamId}/tasks`);
  return (raw as any[])
    .filter((t) => t.status !== "deleted")
    .map((t) => ({
      id: String(t.id || ""),
      title: String(t.title || ""),
      description: String(t.description || ""),
      assignedTo: String(t.assignedTo || ""),
      assignedToName: String(t.assignedToName || ""),
      priority: (["low", "medium", "high", "urgent"].includes(t.priority) ? t.priority : "medium") as TeamTask["priority"],
      status: (["todo", "in_progress", "done"].includes(t.status) ? t.status : "todo") as TeamTask["status"],
      projectId: String(t.projectId || ""),
      createdAt: String(t.createdAt || ""),
      createdBy: String(t.createdBy || ""),
      createdByName: String(t.createdByName || ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createTeamTask(
  actor: VerifiedUser,
  teamId: string,
  data: {
    title: string;
    description?: string;
    assignedTo?: string;
    assignedToName?: string;
    priority?: "low" | "medium" | "high" | "urgent";
    projectId?: string;
  }
): Promise<TeamTask> {
  const { member } = await requireTeamMember(actor, teamId, "member");
  const title = String(data.title || "").trim();
  if (!title) throw new TeamAccessError("Task title is required.");
  const taskId = "task_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const ts = now();
  const task: TeamTask = {
    id: taskId,
    title,
    description: String(data.description || "").trim(),
    assignedTo: String(data.assignedTo || "").trim(),
    assignedToName: String(data.assignedToName || "").trim(),
    priority: (data.priority && ["low", "medium", "high", "urgent"].includes(data.priority)) ? data.priority : "medium",
    status: "todo",
    projectId: String(data.projectId || "").trim(),
    createdAt: ts,
    createdBy: actor.uid,
    createdByName: member.displayName,
  };
  await adminSetDoc(`teams/${teamId}/tasks/${taskId}`, task as never, true);
  return task;
}

export async function updateTeamTask(
  actor: VerifiedUser,
  teamId: string,
  taskId: string,
  updates: Partial<Pick<TeamTask, "title" | "description" | "assignedTo" | "assignedToName" | "priority" | "status">>
): Promise<void> {
  await requireTeamMember(actor, teamId, "member");
  const ts = now();
  await adminUpdateAtomic(`teams/${teamId}/tasks/${taskId}`, (current) => {
    if (!current) return { patch: {}, result: false };
    return {
      patch: { ...updates, updatedAt: ts, updatedBy: actor.uid },
      result: true,
    };
  });
}

export async function deleteTeamTask(actor: VerifiedUser, teamId: string, taskId: string): Promise<void> {
  await requireTeamMember(actor, teamId, "moderator");
  await adminSetDoc(`teams/${teamId}/tasks/${taskId}`, { status: "deleted", deletedAt: now() } as never, true);
}

export async function topupTeamCreditPool(_actor: VerifiedUser, _teamId: string, _amount: number, _paymentReference?: string): Promise<number> {
  // Unverified top-ups are disabled: credits reach a team pool only through
  // startTeamCreditCheckout + confirmTeamCreditCheckout (Paystack-verified).
  throw new TeamAccessError("Use team checkout to buy team credits.");
}

export async function startTeamCreditCheckout(actor: VerifiedUser, teamId: string, packId: string, origin: string) {
  const { TEAM_CREDIT_PACKAGES } = await import("@/lib/teams");
  const pack = TEAM_CREDIT_PACKAGES.find((p) => p.id === packId);
  if (!pack) throw new TeamAccessError("Unknown team credit pack.");
  const { team } = await requireTeamMember(actor, teamId, "member");
  const paystack = await import("@/lib/paystack.server");
  const settlement = paystack.settlementAmount(pack.priceUsd, "USD", null);
  const reference = `BQT${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  await adminSetDoc(`teamCreditOrders/${reference}`, {
    reference, teamId: team.id, creditPoolId: team.creditPoolId, uid: actor.uid, packId: pack.id,
    credits: pack.credits, amount: settlement.amount, currency: settlement.currency,
    status: "pending", createdAt: now(),
  }, false);
  const init = await paystack.initializeTransaction({
    email: actor.email ?? `${actor.uid}@bqsqwad.ai`,
    amount: settlement.amount,
    currency: settlement.currency,
    reference,
    callbackUrl: `${origin}/t/${encodeURIComponent(String((team as { username?: string }).username || team.id))}?team_reference=${reference}`,
    metadata: {
      reference,
      orderReference: reference,
      uid: actor.uid,
      teamId: team.id,
      packId: pack.id,
      credits: pack.credits,
      kind: "team_credits",
    },
  });
  return { checkoutUrl: init.authorization_url, reference };
}

export async function confirmTeamCreditCheckout(actor: VerifiedUser, teamId: string, reference: string) {
  const order = await adminGetDoc(`teamCreditOrders/${reference}`);
  if (!order || String(order.teamId) !== teamId) throw new TeamAccessError("Team order not found.");
  await requireTeamMember(actor, teamId, "member");
  if (order.status === "completed") return { status: "completed" as const, credits: Number(order.credits) };
  const paystack = await import("@/lib/paystack.server");
  const verified = await paystack.verifyTransaction(reference);
  if (verified.status !== "success") return { status: "pending" as const, credits: 0 };
  if (verified.currency.toUpperCase() !== String(order.currency).toUpperCase() ||
      paystack.fromSubunits(verified.amount) + 0.01 < Number(order.amount)) {
    await adminSetDoc(`teamCreditOrders/${reference}`, { status: "failed", updatedAt: now() });
    throw new TeamAccessError("The payment does not match this order. Please contact support.");
  }
  // Claim the order exactly once before crediting the pool.
  const claimed = await adminUpdateAtomic(`teamCreditOrders/${reference}`, (current) => {
    if (!current || current.status === "completed") return { patch: {}, result: false };
    return { patch: { status: "completed", fulfilledAt: now() }, result: true };
  });
  if (!claimed) return { status: "completed" as const, credits: Number(order.credits) };
  const amount = Number(order.credits);
  await adminUpdateAtomic(`teamCreditPools/${String(order.creditPoolId)}`, (current) => ({
    patch: {
      balance: Number((Number(current?.balance || 0) + amount).toFixed(7)),
      lifetimeDeposited: Number((Number(current?.lifetimeDeposited || 0) + amount).toFixed(7)),
      updatedAt: now(),
      lastDepositedBy: actor.uid,
    },
    result: true,
  }));
  return { status: "completed" as const, credits: amount };
}


// ==========================================
// Team Plan Box Operations (Collaborative Planning & BQ Codron Activation)
// ==========================================

export async function listTeamPlans(actor: VerifiedUser, teamId: string): Promise<TeamPlanItem[]> {
  await requireTeamMember(actor, teamId, "viewer");
  const raw = await adminListDocs(`teams/${teamId}/plans`);
  return (raw as any[])
    .filter((p) => p.status !== "deleted")
    .map((p) => ({
      id: String(p.id || ""),
      title: String(p.title || ""),
      details: String(p.details || ""),
      status: (["draft", "review", "approved", "ready", "activated", "completed"].includes(p.status) ? p.status : "draft") as TeamPlanItem["status"],
      submittedBy: String(p.submittedBy || ""),
      submittedByName: String(p.submittedByName || ""),
      approvedBy: p.approvedBy ? String(p.approvedBy) : undefined,
      approvedByName: p.approvedByName ? String(p.approvedByName) : undefined,
      approvedAt: p.approvedAt ? String(p.approvedAt) : undefined,
      createdAt: String(p.createdAt || ""),
      updatedAt: p.updatedAt ? String(p.updatedAt) : undefined,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function approveTeamPlan(
  actor: VerifiedUser,
  teamId: string,
  planId: string
): Promise<TeamPlanItem> {
  const { member } = await requireTeamMember(actor, teamId, "member");
  const role = member.role as string;
  if (role !== "owner" && role !== "admin" && role !== "moderator") {
    throw new TeamAccessError("Only team admins, moderators, or owners can approve plans for execution.");
  }
  const ts = now();
  let updatedPlan: TeamPlanItem | null = null;
  await adminUpdateAtomic(`teams/${teamId}/plans/${planId}`, (current) => {
    if (!current) throw new TeamAccessError("Plan does not exist.");
    const patch: any = {
      status: "approved",
      approvedBy: actor.uid,
      approvedByName: member.displayName || "Admin",
      approvedAt: ts,
      updatedAt: ts,
      updatedBy: actor.uid,
    };
    updatedPlan = { ...(current as any), ...patch };
    return { patch, result: true };
  });
  if (!updatedPlan) throw new TeamAccessError("Plan update did not complete.");
  return updatedPlan;
}

export async function createTeamPlan(
  actor: VerifiedUser,
  teamId: string,
  data: { title: string; details: string; status?: "draft" | "review" | "ready" }
): Promise<TeamPlanItem> {
  const { member } = await requireTeamMember(actor, teamId, "member");
  const title = String(data.title || "").trim();
  if (!title) throw new TeamAccessError("Plan title is required.");
  const planId = "plan_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const ts = now();
  const plan: TeamPlanItem = {
    id: planId,
    title,
    details: String(data.details || "").trim(),
    status: data.status && ["draft", "review", "ready"].includes(data.status) ? data.status : "draft",
    submittedBy: actor.uid,
    submittedByName: member.displayName,
    createdAt: ts,
    updatedAt: ts,
  };
  await adminSetDoc(`teams/${teamId}/plans/${planId}`, plan as never, true);
  return plan;
}

export async function updateTeamPlan(
  actor: VerifiedUser,
  teamId: string,
  planId: string,
  updates: Partial<Pick<TeamPlanItem, "title" | "details" | "status">>
): Promise<void> {
  const { member } = await requireTeamMember(actor, teamId, "member");
  const ts = now();
  if (updates.status === "approved" || updates.status === "ready" || updates.status === "activated") {
    const role = member.role as string;
    if (role !== "owner" && role !== "admin" && role !== "moderator") {
      throw new TeamAccessError("Only team admins, moderators, or owners can approve plans for execution.");
    }
  }
  await adminUpdateAtomic(`teams/${teamId}/plans/${planId}`, (current) => {
    if (!current) return { patch: {}, result: false };
    const patch: any = { ...updates, updatedAt: ts, updatedBy: actor.uid };
    if (updates.status === "approved" || updates.status === "ready" || updates.status === "activated") {
      patch.approvedBy = actor.uid;
      patch.approvedByName = member.displayName || "Admin";
      patch.approvedAt = ts;
    }
    return { patch, result: true };
  });
}

export async function deleteTeamPlan(actor: VerifiedUser, teamId: string, planId: string): Promise<void> {
  await requireTeamMember(actor, teamId, "moderator");
  await adminSetDoc(`teams/${teamId}/plans/${planId}`, { status: "deleted", deletedAt: now() } as never, true);
}

export async function fulfilTeamCreditOrder(reference: string): Promise<{ status: "completed" | "already_completed" | "failed" | "not_paid" }> {
  const order = await adminGetDoc(`teamCreditOrders/${reference}`);
  if (!order) return { status: "failed" };
  if (order.status === "completed") return { status: "already_completed" };
  const paystack = await import("@/lib/paystack.server");
  const verified = await paystack.verifyTransaction(reference);
  if (verified.status !== "success") return { status: "not_paid" };
  if (
    verified.currency.toUpperCase() !== String(order.currency).toUpperCase() ||
    paystack.fromSubunits(verified.amount) + 0.01 < Number(order.amount)
  ) {
    await adminSetDoc(`teamCreditOrders/${reference}`, { status: "failed", updatedAt: now() });
    return { status: "failed" };
  }
  const claimed = await adminUpdateAtomic(`teamCreditOrders/${reference}`, (current) => {
    if (!current || current.status === "completed") return { patch: {}, result: false };
    return { patch: { status: "completed", fulfilledAt: now() }, result: true };
  });
  if (!claimed) return { status: "already_completed" };
  const amount = Number(order.credits);
  await adminUpdateAtomic(`teamCreditPools/${String(order.creditPoolId)}`, (current) => ({
    patch: {
      balance: Number((Number(current?.balance || 0) + amount).toFixed(7)),
      lifetimeDeposited: Number((Number(current?.lifetimeDeposited || 0) + amount).toFixed(7)),
      updatedAt: now(),
      lastDepositedBy: String(order.uid || "system"),
    },
    result: true,
  }));
  return { status: "completed" };
}
