/**
 * Team AI can optionally spend a member's personal credits — only when that
 * member has accepted contribution, within their min/max limits, and only after
 * the team pool is insufficient (or when admin routing prefers member wallets).
 *
 * Stored on teams/{teamId}/members/{uid}:
 *   contributeCredits: boolean
 *   contributeMinCredits?: number   // refuse if personal total below this
 *   contributeMaxPerDay?: number    // daily cap from personal wallet
 *   contributeAcceptedAt?: string
 */
import {
  adminGetDoc,
  adminSetDoc,
  type VerifiedUser,
} from "@/lib/firebase-admin.server";
import { getBalance, spendCredits } from "@/lib/credits.server";
import {
  debitTeamCredits,
  getTeamCreditBalance,
  requireTeamMember,
} from "@/lib/teams.server";

const now = () => new Date().toISOString();

export type ContributeSettings = {
  contributeCredits: boolean;
  contributeMinCredits: number | null;
  contributeMaxPerDay: number | null;
  contributeAcceptedAt: string | null;
};

export async function getContributeSettings(
  teamId: string,
  uid: string,
): Promise<ContributeSettings> {
  const doc = await adminGetDoc(`teams/${teamId}/members/${uid}`);
  return {
    contributeCredits: doc?.contributeCredits === true,
    contributeMinCredits:
      doc?.contributeMinCredits !== undefined && doc?.contributeMinCredits !== ""
        ? Number(doc.contributeMinCredits)
        : null,
    contributeMaxPerDay:
      doc?.contributeMaxPerDay !== undefined && doc?.contributeMaxPerDay !== ""
        ? Number(doc.contributeMaxPerDay)
        : null,
    contributeAcceptedAt: doc?.contributeAcceptedAt
      ? String(doc.contributeAcceptedAt)
      : null,
  };
}

/** Member accepts or revokes personal-credit contribution for this team. */
export async function setContributeSettings(
  user: VerifiedUser,
  teamId: string,
  input: {
    contributeCredits: boolean;
    contributeMinCredits?: number | null;
    contributeMaxPerDay?: number | null;
  },
): Promise<ContributeSettings> {
  await requireTeamMember(user, teamId, "member");
  const patch: Record<string, unknown> = {
    contributeCredits: input.contributeCredits === true,
    contributeMinCredits:
      input.contributeMinCredits === null || input.contributeMinCredits === undefined
        ? ""
        : Number(input.contributeMinCredits),
    contributeMaxPerDay:
      input.contributeMaxPerDay === null || input.contributeMaxPerDay === undefined
        ? ""
        : Number(input.contributeMaxPerDay),
  };
  if (input.contributeCredits) {
    patch.contributeAcceptedAt = now();
  } else {
    patch.contributeAcceptedAt = "";
  }
  await adminSetDoc(`teams/${teamId}/members/${user.uid}`, patch as never);
  return getContributeSettings(teamId, user.uid);
}

function dayKey(): string {
  // Africa/Lagos (GMT+1) calendar day for contribution caps.
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Lagos",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function memberDaySpend(teamId: string, uid: string): Promise<number> {
  const doc = await adminGetDoc(`teams/${teamId}/memberContribute/${dayKey()}_${uid}`);
  return Number(doc?.credits) || 0;
}

async function addMemberDaySpend(teamId: string, uid: string, amount: number) {
  const path = `teams/${teamId}/memberContribute/${dayKey()}_${uid}`;
  const doc = await adminGetDoc(path);
  await adminSetDoc(path, {
    credits: (Number(doc?.credits) || 0) + amount,
    updatedAt: now(),
  } as never);
}

/**
 * Settle team AI usage:
 * 1) Prefer team pool when it has balance.
 * 2) Else, if the acting member opted in and passes min/max, spend personal credits.
 * 3) Else throw no-credits error.
 */
export async function settleTeamOrMemberCredits(input: {
  teamId: string;
  uid: string;
  amount: number;
  requestId: string;
  feature?: string;
}): Promise<{ source: "team" | "member"; remainingTeam: number }> {
  if (!(input.amount > 0)) {
    return { source: "team", remainingTeam: await getTeamCreditBalance(input.teamId) };
  }

  const teamBalance = await getTeamCreditBalance(input.teamId);
  if (teamBalance >= input.amount) {
    const remaining = await debitTeamCredits(input.teamId, input.amount, {
      uid: input.uid,
      requestId: input.requestId,
    });
    return { source: "team", remainingTeam: remaining };
  }

  const settings = await getContributeSettings(input.teamId, input.uid);
  if (!settings.contributeCredits) {
    throw new Error(
      "This team has no credits. Ask an admin to add credits, or continue in your personal chat.",
    );
  }

  const balance = await getBalance(input.uid);
  if (settings.contributeMinCredits != null && balance.total < settings.contributeMinCredits) {
    throw new Error(
      "Your personal balance is below the minimum you set for team contribution.",
    );
  }
  if (balance.total < input.amount) {
    throw new Error(
      "This team has no credits and your personal balance is not enough. Ask an admin to add team credits.",
    );
  }
  if (settings.contributeMaxPerDay != null) {
    const used = await memberDaySpend(input.teamId, input.uid);
    if (used + input.amount > settings.contributeMaxPerDay) {
      throw new Error("You reached your daily personal-credit contribution limit for this team.");
    }
  }

  await spendCredits({
    uid: input.uid,
    feature: input.feature ?? "team_chat",
    credits: input.amount,
    note: `Team AI contribution (${input.teamId})`,
    requestId: input.requestId,
  });
  await addMemberDaySpend(input.teamId, input.uid, input.amount);
  return { source: "member", remainingTeam: teamBalance };
}
