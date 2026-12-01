/**
 * Native endpoint for updating team member roles.
 * Authenticated via Firebase ID token; calls authoritative teams.server.ts.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser, nativeError } from "@/lib/native-api.server";

export const Route = createFileRoute("/api/native/teams/role")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        withNativeUser(request, async (user) => {
          let body: unknown;
          try {
            body = await request.json();
          } catch {
            return nativeError("Invalid JSON body.", 400);
          }

          const payload = body as {
            teamId?: string;
            targetUid?: string;
            role?: "moderator" | "admin" | "member";
          };

          const teamId = String(payload.teamId || "").trim();
          const targetUid = String(payload.targetUid || "").trim();
          const role = String(payload.role || "").trim() as "moderator" | "admin" | "member";

          if (!teamId) return nativeError("Team ID is required.", 400);
          if (!targetUid) return nativeError("Target UID is required.", 400);
          if (!["moderator", "admin", "member"].includes(role)) {
            return nativeError("Role must be moderator, admin, or member.", 400);
          }

          const { setTeamMemberRole, getMember } = await import("@/lib/teams.server");
          try {
            await setTeamMemberRole(user, teamId, targetUid, role);
            const updated = await getMember(teamId, targetUid);
            return Response.json({
              ok: true,
              teamId,
              targetUid,
              role,
              member: updated,
            });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to update member role.";
            return nativeError(msg, 400);
          }
        }),
    },
  },
});
