/**
 * Native Team Chat messages for the Android app.
 *
 * GET  /api/native/teams/messages?teamId=…&channelId=…&limit=30
 * POST /api/native/teams/messages { teamId, channelId, text, attachments? }
 *   Charges the Team Chat rates (text 0.00003/line, voice 0.00001/30 s,
 *   photo 0.00002, file 0.00004, video 0.00003/min): team pool first, then
 *   the member's personal credits. Same code path as the website.
 */
import { createFileRoute } from "@tanstack/react-router";
import { nativeError, withNativeUser } from "@/lib/native-api.server";
import { readNativeJson, str } from "@/lib/native-body.server";

export const Route = createFileRoute("/api/native/teams/messages")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const params = new URL(request.url).searchParams;
          const teamId = str(params.get("teamId"), 120);
          const channelId = str(params.get("channelId") ?? params.get("projectId"), 120);
          if (!teamId) return nativeError("Team ID is required.", 400);
          if (!channelId) return nativeError("Channel ID is required.", 400);
          const limit = Math.max(1, Math.min(100, Number(params.get("limit")) || 30));
          const teams = await import("@/lib/teams.server");
          await teams.requireTeamMember(user, teamId, "viewer");
          return Response.json({ messages: await teams.listMessages(teamId, channelId, limit) });
        }),
      POST: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const body = await readNativeJson(request);
          if (!body) return nativeError("Invalid JSON body.", 400);
          const { sendTeamMemberMessage } = await import("@/lib/team-member-message.server");
          const result = await sendTeamMemberMessage(user, {
            teamId: str(body.teamId, 120),
            projectId: str(body.channelId ?? body.projectId, 120),
            text: body.text,
            attachments: body.attachments,
          });
          let balance: number | null = null;
          try {
            const { getBalance } = await import("@/lib/credits.server");
            balance = (await getBalance(user.uid)).total;
          } catch {
            balance = null;
          }
          return Response.json({ ok: true, ...result, balance });
        }),
    },
  },
});
