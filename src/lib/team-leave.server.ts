import {
  adminDeleteDoc,
  adminSetDoc,
  type VerifiedUser,
} from "@/lib/firebase-admin.server";
import { getMember, getTeam, requireTeamMember, TeamAccessError } from "@/lib/teams.server";

const now = () => new Date().toISOString();

/** Member leaves the team. Owner must transfer ownership first. */
export async function leaveTeam(user: VerifiedUser, teamId: string): Promise<void> {
  const { team, member } = await requireTeamMember(user, teamId, "viewer");
  if (member.role === "owner") {
    throw new TeamAccessError(
      "Transfer ownership to another admin before leaving this team.",
    );
  }
  await adminDeleteDoc(`teams/${teamId}/members/${user.uid}`);
  const count = Math.max(0, team.memberCount - 1);
  await adminSetDoc(`teams/${teamId}`, {
    memberCount: count,
    updatedAt: now(),
  } as never);
}

export async function transferOwnership(
  actor: VerifiedUser,
  teamId: string,
  newOwnerUid: string,
): Promise<void> {
  const { member } = await requireTeamMember(actor, teamId, "owner");
  if (member.role !== "owner") throw new TeamAccessError("Only the owner can transfer ownership.");
  const target = await getMember(teamId, newOwnerUid);
  if (!target || target.status !== "active") {
    throw new TeamAccessError("New owner must be an active member.");
  }
  await adminSetDoc(`teams/${teamId}/members/${newOwnerUid}`, { role: "owner" } as never);
  await adminSetDoc(`teams/${teamId}/members/${actor.uid}`, { role: "admin" } as never);
  await adminSetDoc(`teams/${teamId}`, {
    ownerUid: newOwnerUid,
    updatedAt: now(),
  } as never);
}
