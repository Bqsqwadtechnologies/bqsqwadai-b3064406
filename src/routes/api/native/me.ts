/**
 * Account summary (profile + live credit balance + plans) for the BQ Sqwad AI Android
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
          const { adminGetDoc } = await import("@/lib/firebase-admin.server");
          const userDoc = await adminGetDoc(`users/${user.uid}`).catch(() => null);
          const { getBalance } = await import("@/lib/credits.server");
          const balance = await getBalance(user.uid);
          const { listEntitlements } = await import("@/lib/entitlements.server");
          const entitlements = await listEntitlements(user.uid).catch(() => ({
            items: [] as Array<{
              planId: string;
              module: string;
              state: string;
              expiresAt: string | null;
              includedFeatures: string[];
            }>,
            adminPlanTest: false,
            updatedAt: null as string | null,
          }));

          return Response.json({
            uid: user.uid,
            email: user.email ?? "",
            name: user.name ?? "",
            photo: user.picture ?? "",
            isAdmin: !!user.isAdmin,
            cardVerified: userDoc?.cardVerified === true,
            cardVerifiedAt: userDoc?.cardVerifiedAt ?? null,
            verifiedCardLast4: userDoc?.verifiedCardLast4 ?? null,
            verifiedCardBrand: userDoc?.verifiedCardBrand ?? null,
            credits: balance,
            plans: entitlements.items.map((p) => ({
              planId: p.planId,
              module: p.module,
              state: p.state,
              expiresAt: p.expiresAt,
              includedFeatures: p.includedFeatures,
            })),
            adminPlanTest: entitlements.adminPlanTest,
          });
        } catch {
          return Response.json({ error: "Sign in required." }, { status: 401 });
        }
      },

      /**
       * Starts account deletion from the app. It reuses the website's verified
       * flow: the request is recorded and a confirmation email is sent, so
       * nothing is deleted from a single tap on a phone.
       */
      DELETE: async ({ request }) => {
        const idToken = (request.headers.get("authorization") ?? "")
          .replace(/^Bearer\s+/i, "")
          .trim();
        if (idToken.length < 20) {
          return Response.json({ error: "Sign in required." }, { status: 401 });
        }
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          const user = await verifyIdToken(idToken);
          if (!user.email) {
            return Response.json(
              { error: "Your account has no email address, so deletion must be requested on the website." },
              { status: 400 },
            );
          }
          const { createDeletionRequest } = await import("@/lib/deletion.server");
          const result = await createDeletionRequest({
            email: user.email,
            reason: "Requested from the BQ Sqwad AI Android app.",
            origin: "https://bqsqwadai.com",
          });
          return Response.json({ ok: true, emailed: result.emailed });
        } catch {
          return Response.json({ error: "Could not start the deletion request." }, { status: 500 });
        }
      },
    },
  },
});
