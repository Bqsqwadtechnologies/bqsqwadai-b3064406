/**
 * Native Teams API for the Android app. Same server logic as the website
 * (teams.server.ts): every action re-checks membership and role server-side.
 *
 * GET  /api/native/teams            → teams the caller belongs to, with role and pool balance
 * GET  /api/native/teams?teamId=…   → one team, the caller's membership, pool balance, channels
 * POST /api/native/teams            → { action, ... } dispatcher
 *
 * Team credit purchases are not offered here: Android buys credits through
 * the app store flow only.
 */
import { createFileRoute } from "@tanstack/react-router";
import { nativeError, withNativeUser } from "@/lib/native-api.server";
import { readNativeJson, str } from "@/lib/native-body.server";
import type { TeamVisibility } from "@/lib/teams";

const ROLES = ["moderator", "admin", "member"] as const;
const THEMES = ["blue", "indigo", "violet", "cyan"] as const;

export const Route = createFileRoute("/api/native/teams/")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const teams = await import("@/lib/teams.server");
          const { TEAM_MESSAGE_RATES } = await import("@/lib/team-message-pricing");
          const teamId = new URL(request.url).searchParams.get("teamId")?.trim() ?? "";
          if (teamId) {
            const team = await teams.getTeam(teamId);
            if (!team) return nativeError("Team not found.", 404);
            const member = await teams.getMember(teamId, user.uid);
            if (!member || member.status !== "active") return nativeError("Active team membership is required.", 403);
            const [balance, channels] = await Promise.all([
              teams.getTeamCreditBalance(teamId),
              teams.listProjects(teamId),
            ]);
            return Response.json({ team, member, balance, channels, messageRates: TEAM_MESSAGE_RATES });
          }
          const mine = await teams.listMyTeams(user);
          const items = await Promise.all(
            mine.map(async (team) => ({
              ...team,
              creditBalance: team.myStatus === "active" ? await teams.getTeamCreditBalance(team.id).catch(() => 0) : 0,
            })),
          );
          return Response.json({ teams: items, messageRates: TEAM_MESSAGE_RATES });
        }),
      POST: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const body = await readNativeJson(request);
          if (!body) return nativeError("Invalid JSON body.", 400);
          const teams = await import("@/lib/teams.server");
          const action = str(body.action, 40);
          const teamId = str(body.teamId, 120);
          const needTeam = () => {
            if (!teamId) throw new Error("Team ID is required.");
          };
          switch (action) {
            case "checkUsername":
              return Response.json(await teams.checkTeamUsername(str(body.username, 60)));
            case "create": {
              const theme = str(body.themeColor, 20) as (typeof THEMES)[number];
              const team = await teams.createTeam(user, {
                name: str(body.name, 120),
                username: str(body.username, 60),
                visibility: (str(body.visibility, 20) || undefined) as TeamVisibility | undefined,
                description: str(body.description, 1000) || undefined,
                logoUrl: str(body.logoUrl, 1000) || undefined,
                themeColor: THEMES.includes(theme) ? theme : undefined,
              });
              return Response.json({ ok: true, team });
            }
            case "search":
              return Response.json({ teams: await teams.searchTeams(str(body.query, 120), user.uid) });
            case "join":
              needTeam();
              return Response.json({ ok: true, result: await teams.joinTeam(user, teamId) });
            case "approveMember":
              needTeam();
              await teams.approveMember(user, teamId, str(body.targetUid, 128));
              return Response.json({ ok: true });
            case "listMembers":
              needTeam();
              await teams.requireTeamMember(user, teamId, "viewer");
              return Response.json({ members: await teams.listMembers(teamId) });
            case "setRole": {
              needTeam();
              const role = str(body.role, 20) as (typeof ROLES)[number];
              if (!ROLES.includes(role)) return nativeError("Role must be moderator, admin, or member.", 400);
              await teams.setTeamMemberRole(user, teamId, str(body.targetUid, 128), role);
              return Response.json({ ok: true, role });
            }
            case "setSpendLimit": {
              needTeam();
              const raw = body.limitCredits;
              const limit = raw === null || raw === undefined || raw === "" ? null : Number(raw);
              if (limit !== null && !(Number.isFinite(limit) && limit >= 0)) {
                return nativeError("Spending limit must be a positive number or empty.", 400);
              }
              await teams.setTeamMemberSpendLimit(user, teamId, str(body.targetUid, 128), limit);
              return Response.json({ ok: true });
            }
            case "createChannel": {
              needTeam();
              const channel = await teams.createProject(user, teamId, {
                name: str(body.name, 120),
                description: str(body.description, 1000) || undefined,
              });
              return Response.json({ ok: true, channel });
            }
            case "updateBranding": {
              needTeam();
              const theme = str(body.themeColor, 20) as (typeof THEMES)[number];
              const team = await teams.updateTeamBranding(user, teamId, {
                logoUrl: str(body.logoUrl, 1000) || undefined,
                themeColor: THEMES.includes(theme) ? theme : undefined,
              });
              return Response.json({ ok: true, team });
            }
            default:
              return nativeError("Unknown team action.", 400);
          }
        }),
    },
  },
});
