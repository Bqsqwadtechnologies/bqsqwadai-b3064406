import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tok = z.string().min(20);

async function adminUser(idToken: string) {
  const { verifyIdToken } = await import("@/lib/firebase-admin.server");
  const u = await verifyIdToken(idToken);
  if (!u.isAdmin && !u.isSuperAdmin) throw new Error("Administrators only.");
  return u;
}
async function audit(u: { uid: string; email: string | null }, action: string) {
  const a = await import("@/lib/audit.server");
  await a.logAudit({ actorUid: u.uid, actorEmail: u.email, action, target: "admin.passcode" }).catch(() => undefined);
}
const P = () => import("@/lib/admin-passcode.server");

export const adminPasscodeStatus = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: tok }).parse(d))
  .handler(async ({ data }) => { const u = await adminUser(data.idToken); return (await P()).status(u.uid); });

export const unlockAdminDashboard = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: tok, passcode: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const u = await adminUser(data.idToken);
    try { const r = await (await P()).unlock(u.uid, data.passcode); await audit(u, "admin.passcode.unlock"); return r; }
    catch (e) { await audit(u, "admin.passcode.failed"); throw new Error(e instanceof Error ? e.message : "Unlock failed"); }
  });

export const lockAdminDashboard = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: tok }).parse(d))
  .handler(async ({ data }) => { const u = await adminUser(data.idToken); await (await P()).lock(u.uid); await audit(u, "admin.passcode.lock"); return { ok: true }; });

/** Only the owner / super admin may set, change or remove the dashboard password. */
export const setAdminPasscode = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: tok, current: z.string().max(200).nullable(), next: z.string().max(200).nullable() }).parse(d))
  .handler(async ({ data }) => {
    const u = await adminUser(data.idToken);
    const { resolveAdmin } = await import("@/lib/admin-access.server");
    const id = await resolveAdmin(data.idToken);
    if (!(id.isOwner || id.isSuperAdmin || id.role === "super_admin")) throw new Error("Only the owner or a super admin can change the dashboard password.");
    const p = await P();
    try {
      if (data.next) { await p.setPasscode(data.current, data.next); await p.unlock(u.uid, data.next); await audit(u, "admin.passcode.set"); }
      else { await p.removePasscode(data.current ?? ""); await audit(u, "admin.passcode.removed"); }
    } catch (e) { throw new Error(e instanceof Error ? e.message : "Could not save"); }
    return p.status(u.uid);
  });
