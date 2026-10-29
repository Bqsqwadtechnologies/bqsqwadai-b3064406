import { createServerFn } from "@tanstack/react-start";
import { verifyIdToken } from "@/lib/firebase-admin.server";
import { leaveTeam, transferOwnership } from "@/lib/team-leave.server";
import {
  getContributeSettings,
  setContributeSettings,
} from "@/lib/team-member-credits.server";

async function auth(idToken: string) {
  if (!idToken) throw new Error("Please sign in again.");
  return verifyIdToken(idToken);
}

export const teamLeave = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
}) => {
  const user = await auth(data.idToken);
  await leaveTeam(user, data.teamId);
  return { ok: true };
});

export const teamTransferOwner = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
  newOwnerUid: string;
}) => {
  const user = await auth(data.idToken);
  await transferOwnership(user, data.teamId, data.newOwnerUid);
  return { ok: true };
});

export const teamGetContribute = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
}) => {
  const user = await auth(data.idToken);
  return getContributeSettings(data.teamId, user.uid);
});

/** Member opts in/out of using their personal credits for team AI. Team admins cannot set prices. */
export const teamSetContribute = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
  contributeCredits: boolean;
  contributeMinCredits?: number | null;
  contributeMaxPerDay?: number | null;
}) => {
  const user = await auth(data.idToken);
  return setContributeSettings(user, data.teamId, {
    contributeCredits: data.contributeCredits,
    contributeMinCredits: data.contributeMinCredits,
    contributeMaxPerDay: data.contributeMaxPerDay,
  });
});
