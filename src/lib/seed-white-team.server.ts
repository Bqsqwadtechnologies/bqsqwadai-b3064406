/**
 * One-time (idempotent) seed for the recommended public team "White".
 * Username `white` is reserved for non-admins; only an admin may create it.
 */
import type { VerifiedUser } from "@/lib/firebase-admin.server";
import { createTeam, getTeamByUsername } from "@/lib/teams.server";
import { RECOMMENDED_TEAM_USERNAME } from "@/lib/teams";

export async function ensureWhiteTeam(admin: VerifiedUser) {
  if (!admin.isAdmin) {
    throw new Error("Only an administrator can seed the White team.");
  }
  const existing = await getTeamByUsername(RECOMMENDED_TEAM_USERNAME);
  if (existing) return { created: false, team: existing };

  const team = await createTeam(admin, {
    name: "White",
    username: RECOMMENDED_TEAM_USERNAME,
    visibility: "public",
    description:
      "The recommended community team on BQ Sqwad AI. Join to plan and chat with others and the AI.",
  });
  return { created: true, team };
}
