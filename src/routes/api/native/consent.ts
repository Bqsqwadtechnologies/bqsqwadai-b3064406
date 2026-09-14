/**
 * Privacy and consent for the BQ Sqwad AI Android app.
 *
 * GET returns the current wording plus the caller's own recorded choices.
 * POST records an explicit choice through the same server function the website
 * uses, so a choice made on the phone appears on the website and vice versa.
 * Optional consent stays off unless the person accepts it here.
 */
import { createFileRoute } from "@tanstack/react-router";
import { nativeError, withNativeUser } from "@/lib/native-api.server";

export const Route = createFileRoute("/api/native/consent")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const { getConsentCopy, getUserConsent } = await import("@/lib/consent.server");
          const [copy, consent] = await Promise.all([getConsentCopy(), getUserConsent(user.uid)]);
          return Response.json({ copy, consent });
        }),

      POST: async ({ request }) => {
        const body = (await request.json().catch(() => null)) as
          | {
              privacyAccepted?: unknown;
              aiImprovement?: unknown;
              cookies?: { analytics?: unknown; preferences?: unknown };
            }
          | null;
        if (!body) return nativeError("A consent choice is required.", 400);

        const improvement: "accepted" | "rejected" | undefined =
          body.aiImprovement === "accepted"
            ? "accepted"
            : body.aiImprovement === "rejected"
              ? "rejected"
              : undefined;
        const update = {
          ...(body.privacyAccepted === true ? { privacyAccepted: true } : {}),
          ...(improvement ? { aiImprovement: improvement } : {}),
          ...(body.cookies
            ? {
                cookies: {
                  analytics: body.cookies.analytics === true,
                  preferences: body.cookies.preferences === true,
                },
              }
            : {}),
        };
        if (Object.keys(update).length === 0) {
          return nativeError("A consent choice is required.", 400);
        }

        return withNativeUser(request, async (user) => {
          const { recordUserConsent } = await import("@/lib/consent.server");
          const consent = await recordUserConsent(user.uid, update);
          return Response.json({ consent });
        });
      },
    },
  },
});
