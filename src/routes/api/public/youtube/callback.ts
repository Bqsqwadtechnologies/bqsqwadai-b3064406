import { createFileRoute } from "@tanstack/react-router";

/** Google OAuth return for "Connect YouTube channel". The signed state proves who started it. */
export const Route = createFileRoute("/api/public/youtube/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const back = (origin: string, qs: string) =>
          new Response(null, { status: 302, headers: { Location: `${origin}/organization/studio?${qs}` } });
        const state = url.searchParams.get("state") ?? "";
        const code = url.searchParams.get("code");
        const yt = await import("@/lib/youtube.server");
        let parsed: { orgId: string; uid: string; origin: string };
        try {
          parsed = await yt.verifyState(state);
        } catch {
          return new Response("Invalid or expired request.", { status: 400 });
        }
        if (!code) return back(parsed.origin, `org=${parsed.orgId}&youtube=cancelled`);
        try {
          await yt.completeOAuth(code, parsed.orgId, parsed.uid, parsed.origin);
          const audit = await import("@/lib/audit.server");
          await audit.logAudit({ actorUid: parsed.uid, actorEmail: null, action: "studio.youtube.connected", target: parsed.orgId });
          return back(parsed.origin, `org=${parsed.orgId}&youtube=connected`);
        } catch (e) {
          const msg = encodeURIComponent(e instanceof Error ? e.message : "Connection failed");
          return back(parsed.origin, `org=${parsed.orgId}&youtube=error&msg=${msg}`);
        }
      },
    },
  },
});
