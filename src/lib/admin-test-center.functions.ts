/** Admin Test Center API — runs the feature checks and lists past runs. Admin only. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

export const runAdminTests = createServerFn({ method: "POST" })
  .inputValidator(tokenOnly)
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const ip = await guard.callerIp();
    const identity = await access.requirePermission(data.idToken, "system.manage", ip);
    const center = await import("./admin-test-center.server");
    const run = await center.runTestSuite({ uid: identity.uid, email: identity.email });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email ?? "",
      role: identity.role,
      action: "tests.run",
      target: "adminTestCenter",
      summary: `Ran the feature test suite: ${run.passed} passed, ${run.failed} failed, ${run.warned} warnings.`,
      ip,
    });
    return { run };
  });

export const listAdminTestRuns = createServerFn({ method: "POST" })
  .inputValidator(tokenOnly)
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    await access.requirePermission(data.idToken, "system.manage", await guard.callerIp());
    const center = await import("./admin-test-center.server");
    return { runs: await center.listTestRuns() };
  });
