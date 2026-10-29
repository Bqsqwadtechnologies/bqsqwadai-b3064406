/** Team-related notification helpers. */
import { notifyTaskComplete } from "@/lib/notifications.server";

export async function notifyTeamInvite(uid: string, teamName: string, username: string) {
  return notifyTaskComplete({
    uid,
    kind: "system",
    title: "Team invitation",
    body: `You were invited to ${teamName}`,
    link: `/t/${username}`,
  });
}

export async function notifyTeamJoinRequest(
  adminUid: string,
  memberName: string,
  teamName: string,
  username: string,
) {
  return notifyTaskComplete({
    uid: adminUid,
    kind: "system",
    title: "Join request",
    body: `${memberName} wants to join ${teamName}`,
    link: `/t/${username}`,
  });
}

export async function notifyTeamApproved(uid: string, teamName: string, username: string) {
  return notifyTaskComplete({
    uid,
    kind: "system",
    title: "Team join approved",
    body: `You are now a member of ${teamName}`,
    link: `/t/${username}`,
  });
}

export async function notifyTeamLowCredits(adminUids: string[], teamName: string, username: string) {
  await Promise.all(
    adminUids.map((uid) =>
      notifyTaskComplete({
        uid,
        kind: "system",
        title: "Team credits low",
        body: `${teamName} needs more credits for AI replies`,
        link: `/t/${username}`,
      }).catch(() => undefined),
    ),
  );
}
