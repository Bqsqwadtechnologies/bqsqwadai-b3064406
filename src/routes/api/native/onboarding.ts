/** GET/POST /api/native/onboarding — shared with Android app. */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/native/onboarding")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const idToken = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
        if (idToken.length < 20) return Response.json({ error: "Sign in required." }, { status: 401 });
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          const user = await verifyIdToken(idToken);
          const { getOnboarding, needsOnboarding } = await import("@/lib/onboarding.server");
          const profile = await getOnboarding(user.uid);
          return Response.json({ profile, needsOnboarding: await needsOnboarding(user.uid) });
        } catch {
          return Response.json({ error: "Sign in required." }, { status: 401 });
        }
      },
      POST: async ({ request }) => {
        const idToken = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
        if (idToken.length < 20) return Response.json({ error: "Sign in required." }, { status: 401 });
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          const user = await verifyIdToken(idToken);
          const body = (await request.json()) as Record<string, unknown>;
          const age = typeof body.age === "number" ? body.age : Number(body.age);
          if (!Number.isFinite(age) || age < 0) {
            return Response.json({ error: "Age is required." }, { status: 400 });
          }
          const { isUnderAge, DEFAULT_MIN_AGE } = await import("@/lib/onboarding");
          if (isUnderAge(age, DEFAULT_MIN_AGE)) {
            return Response.json({ error: "age_blocked", message: "Not available for this age group." }, { status: 403 });
          }
          const { saveOnboarding } = await import("@/lib/onboarding.server");
          await saveOnboarding(user.uid, {
            age,
            dateOfBirth: typeof body.dateOfBirth === "string" ? body.dateOfBirth : null,
            purposes: Array.isArray(body.purposes) ? (body.purposes as never[]) : [],
            role: (body.role as never) ?? null,
            roleOther: typeof body.roleOther === "string" ? body.roleOther : null,
            theme: typeof body.theme === "string" ? body.theme : "system",
            completedAt: new Date().toISOString(),
            version: typeof body.version === "number" ? body.version : 1,
          });
          return Response.json({ ok: true });
        } catch {
          return Response.json({ error: "Could not save onboarding." }, { status: 500 });
        }
      },
    },
  },
});
