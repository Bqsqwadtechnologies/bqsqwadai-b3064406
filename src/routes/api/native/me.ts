/**
 * Account summary (profile + live credit balance) for the BQ Sqwad AI Android
 * app. Read-only, and it reuses the exact same balance logic the website uses,
 * so the app can never show a different number.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/native/me")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const idToken = (request.headers.get("authorization") ?? "")
          .replace(/^Bearer\s+/i, "")
          .trim();
        if (idToken.length < 20) {
          return Response.json({ error: "Sign in required." }, { status: 401 });
        }

        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          const user = await verifyIdToken(idToken);
          const { ensureChatProfile } = await import("@/lib/chat.server");
          await ensureChatProfile(idToken).catch(() => {});
          const { getBalance } = await import("@/lib/credits.server");
          const balance = await getBalance(user.uid);

          return Response.json({
            uid: user.uid,
            email: user.email ?? "",
            name: user.name ?? "",
            photo: user.picture ?? "",
            isAdmin: !!user.isAdmin,
            credits: balance,
          });
        } catch {
          return Response.json({ error: "Sign in required." }, { status: 401 });
        }
      },
    },
  },
});
