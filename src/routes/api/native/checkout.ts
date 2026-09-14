/**
 * Secure checkout for the BQ Sqwad AI Android app.
 *
 * The phone never holds a payment secret and never tells the server that it
 * paid. It asks for a checkout session (`POST` with `action: "start"`), opens
 * the hosted payment page the provider returns, and then asks the server to
 * confirm the reference (`action: "confirm"`). Only the server talks to the
 * payment provider, decides the price and delivers the credits — the exact same
 * code path the website uses.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser, nativeError } from "@/lib/native-api.server";

/** Return address for the provider's hosted page. */
const CALLBACK_ORIGIN = "https://bqsqwadai.com";

export const Route = createFileRoute("/api/native/checkout")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const body = (await request.json().catch(() => null)) as
            | {
                action?: unknown;
                kind?: unknown;
                planId?: unknown;
                promoCode?: unknown;
                autoRenew?: unknown;
                reference?: unknown;
              }
            | null;
          if (!body) return nativeError("Invalid request.", 400);

          const checkout = await import("@/lib/checkout.server");
          const action = typeof body.action === "string" ? body.action : "start";

          if (action === "confirm") {
            const reference = typeof body.reference === "string" ? body.reference.trim() : "";
            if (reference.length < 6 || reference.length > 120) {
              return nativeError("Invalid payment reference.", 400);
            }
            const result = await checkout.confirmCheckout({ uid: user.uid, reference });
            return Response.json(result);
          }

          if (action !== "start") return nativeError("Unknown action.", 400);

          const kind = body.kind === "package" ? "package" : "subscription";
          const planId = typeof body.planId === "string" ? body.planId.trim() : "";
          if (planId.length < 1 || planId.length > 60) {
            return nativeError("Choose a plan or credit package first.", 400);
          }

          const session = await checkout.startCheckout({
            uid: user.uid,
            email: user.email,
            kind,
            planId,
            ...(typeof body.promoCode === "string" && body.promoCode.trim()
              ? { promoCode: body.promoCode.trim() }
              : {}),
            origin: CALLBACK_ORIGIN,
            autoRenew: body.autoRenew === true,
          });

          return Response.json(session);
        }),
    },
  },
});
