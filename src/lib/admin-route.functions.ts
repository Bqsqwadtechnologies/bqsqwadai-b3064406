import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Server-side gate for the admin route. The selected permission is read from the verified role. */
export const verifyAdminRouteAccess = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => z.object({ idToken: z.string().min(20) }).parse(value))
  .handler(async ({ data }) => {
    const access = await import("@/lib/admin-access.server");
    const identity = await access.resolveAdmin(data.idToken, null);
    const permission = identity.permissions[0] ?? "users.read";
    await access.requirePermission(data.idToken, permission, null);
    return { ok: true as const };
  });
