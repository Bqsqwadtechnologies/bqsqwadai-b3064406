/**
 * Team workspace — client-safe types.
 *
 * A team is a shared AI group chat: members plan together, the AI recognizes
 * every participant by name, and all token usage is billed to the team credit
 * pool (never a member's personal balance).
 *
 * Collections (server-authoritative; browser never writes Firestore directly):
 *   teams/{teamId}
 *   teamUsernames/{username}          unique, transactional
 *   teams/{teamId}/members/{uid}
 *   teams/{teamId}/projects/{pid}
 *   teams/{teamId}/projects/{pid}/messages/{mid}
 *   teams/{teamId}/memory/{id}
 *   teams/{teamId}/usage/{yyyymm}_{uid}
 *   teamInvites/{token}
 */

export type TeamVisibility = "public" | "private";
export type TeamMemberRole = "owner" | "admin" | "moderator" | "member" | "viewer";
export const TEAM_ROLE_RANK: Record<TeamMemberRole, number> = {
  viewer: 1, member: 2, moderator: 3, admin: 4, owner: 5,
};

export type TeamMemberStatus = "active" | "pending" | "invited";

export type Team = {
  id: string;
  name: string;
  /** Unique handle; one team only. Used in /t/{username}. */
  username: string;
  logoUrl: string | null;
  themeColor: "blue" | "indigo" | "violet" | "cyan";
  visibility: TeamVisibility;
  ownerUid: string;
  /** Points at the shared credit pool document used for team AI spend. */
  creditPoolId: string;
  memberCount: number;
  projectCount: number;
  description: string;
  memberMessagePriceCredits: number;
  createdAt: string;
  updatedAt: string;
};

export type TeamMember = {
  uid: string;
  teamId: string;
  role: TeamMemberRole;
  displayName: string;
  photoUrl: string | null;
  email: string | null;
  status: TeamMemberStatus;
  tags: string[];
  joinedAt: string;
  spendLimitCredits: number | null;
};

export type TeamProject = {
  id: string;
  teamId: string;
  name: string;
  description: string;
  createdBy: string;
  lastMessageAt: string | null;
  archived: boolean;
  createdAt: string;
};

export type TeamMessageAuthor = string | "ai";

export type TeamMessage = {
  id: string;
  teamId: string;
  projectId: string;
  authorUid: TeamMessageAuthor;
  authorName: string;
  text: string;
  attachments: Array<{
    id: string;
    name: string;
    mimeType: string;
    url: string;
    size?: number;
    durationSec?: number;
  }>;
  createdAt: string;
  tokenUsage?: {
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
  };
  credits?: number;
  creditsCharged?: number;
  sources?: Array<{ title: string; url: string; domain?: string }>;
};

export type TeamMemory = {
  id: string;
  teamId: string;
  title: string;
  text: string;
  createdBy: string;
  createdAt: string;
};

export type TeamInvite = {
  token: string;
  teamId: string;
  email: string | null;
  role: TeamMemberRole;
  createdBy: string;
  expiresAt: string;
  status: "pending" | "accepted" | "declined" | "expired";
};

export type TeamSummary = Pick<
  Team,
  "id" | "name" | "username" | "logoUrl" | "visibility" | "memberCount" | "projectCount" | "description"
> & {
  themeColor?: Team["themeColor"];
  myRole?: TeamMemberRole;
  myStatus?: TeamMemberStatus;
};

/** Reserved usernames that cannot be claimed by user teams. */
export const RESERVED_TEAM_USERNAMES = new Set([
  "white",
  "system",
  "admin",
  "bq",
  "bqsqwad",
  "official",
  "support",
  "help",
]);

/** Default recommended team shown on first join / onboarding. */
export const RECOMMENDED_TEAM_USERNAME = "white";

export type TeamCreditPackage = {
  id: string;
  credits: number;
  priceUsd: number;
  label: string;
  popular?: boolean;
};

export const TEAM_CREDIT_PACKAGES: TeamCreditPackage[] = [
  { id: "team-pack-100", credits: 100, priceUsd: 15, label: "Starter Pack", popular: false },
  { id: "team-pack-200", credits: 200, priceUsd: 29, label: "Most Popular", popular: true },
  { id: "team-pack-500", credits: 500, priceUsd: 65, label: "Pro Team Pack", popular: false },
];

export interface TeamPlanItem {
  id: string;
  title: string;
  details: string;
  status: "draft" | "review" | "approved" | "ready" | "activated" | "completed";
  submittedBy: string;
  submittedByName: string;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface TeamTaskItem {
  id: string;
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "todo" | "in_progress" | "done";
  assignedTo?: string;
  assignedToName?: string;
  projectId?: string;
  createdAt: string;
  updatedAt?: string;
}
