import { useEffect, useState } from "react";
import { Loader2, ShieldCheck, UserCog, Fingerprint, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getFirebaseAuth } from "@/lib/firebase";
import { ADMIN_PERMISSIONS, PERMISSION_LABEL, ADMIN_ROLES, ROLE_DESCRIPTION, ROLE_LABEL, type AdminPermission, type AdminRole } from "@/lib/admin-roles";
import { startRegistration } from "@simplewebauthn/browser";
import {
  adminDecideApproval,
  adminGrantRole,
  adminListRoles,
  adminReviewAccess,
  adminRevokeRole,
  adminSaveSecurity,
  adminGeneratePasskeyRegistrationOptions,
  adminVerifyPasskeyRegistration,
  adminListSessions,
  adminRevokeSession,
} from "@/lib/admin-learning.functions";

type RegistrationResponseJSON = any;
type PublicKeyCredentialCreationOptionsJSON = any;

type Data = Awaited<ReturnType<typeof adminListRoles>>;

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

export function AdminRoles() {
  const [data, setData] = useState<Data | null>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState<string | null>(null);
  const [uid, setUid] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminRole>("support_admin");
  const [extraPermissions, setExtraPermissions] = useState<AdminPermission[]>([]);
  const [roleNote, setRoleNote] = useState("");
  const [minutes, setMinutes] = useState(120);
  const [allowlist, setAllowlist] = useState("");
  const [requireMfa, setRequireMfa] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const idToken = await token();
      const [result, sessionList] = await Promise.all([
        adminListRoles({ data: { idToken } }),
        adminListSessions({ data: { idToken } })
      ]);
      setData(result);
      setSessions(sessionList);
      setDenied(null);
      setMinutes(result.security.sessionMinutes);
      setRequireMfa(result.security.requireMfa);
      setAllowlist(result.security.superAdminIpAllowlist.join(", "));
    } catch (error) {
      if (error instanceof Error && error.message.includes("Verification required")) {
        setDenied("Step-up authentication required to view security settings.");
      } else {
        setDenied(error instanceof Error ? error.message : "Access denied");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (denied) {
    return (
      <Section className="py-8">
        <div className="panel p-6 text-sm text-muted-foreground">{denied}</div>
      </Section>
    );
  }

  const grant = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const cleanNote = roleNote.trim();
      if (cleanNote.length < 4) {
        toast.error("Add a reason of at least 4 characters for the role change.");
        return;
      }
      await adminGrantRole({
        data: {
          idToken: await token(),
          uid: uid.trim(),
          email: email.trim(),
          role,
          extraPermissions: extraPermissions.filter((permission) => permission !== "admins.manage"),
          note: cleanNote,
          requestId: crypto.randomUUID(),
          confirmed: true,
        },
      });
      setUid("");
      setEmail("");
      setRole("support_admin");
      setExtraPermissions([]);
      setRoleNote("");
      toast.success("Admin role and task permissions saved.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save role");
    }
  };

  const revoke = async (targetUid: string) => {
    try {
      const reason = window.prompt("Why are you revoking this admin access?");
      if (!reason || reason.trim().length < 4) {
        toast.error("A revocation reason of at least 4 characters is required.");
        return;
      }
      const result = await adminRevokeRole({
        data: { idToken: await token(), uid: targetUid, reason: reason.trim(), requestId: crypto.randomUUID(), confirmed: true },
      });
      toast.success(
        result.revoked
          ? "Admin access revoked."
          : "A second admin must approve this revocation (four-eyes).",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not revoke access");
    }
  };

  const review = async (targetUid: string) => {
    try {
      await adminReviewAccess({ data: { idToken: await token(), uid: targetUid } });
      toast.success("Access review recorded.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record review");
    }
  };

  const registerPasskey = async () => {
    try {
      const idToken = await token();
      const options = (await adminGeneratePasskeyRegistrationOptions({ data: { idToken } })) as PublicKeyCredentialCreationOptionsJSON;
      const registration = await startRegistration({ optionsJSON: options });
      await adminVerifyPasskeyRegistration({
        data: { idToken, registration: registration as RegistrationResponseJSON },
      });
      toast.success("Passkey registered successfully.");
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "Passkey registration failed");
    }
  };

  const revokeAdminSession = async (targetUid: string) => {
    try {
      await adminRevokeSession({ 
        data: { idToken: await token(), uid: targetUid } 
      });
      toast.success("Session revoked.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not revoke session");
    }
  };

  const decide = async (id: string, approve: boolean) => {
    try {
      await adminDecideApproval({ data: { idToken: await token(), id, approve } });
      toast.success(approve ? "Approved." : "Rejected.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the request");
    }
  };

  const saveSecurity = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await adminSaveSecurity({
        data: {
          idToken: await token(),
          requireMfa,
          sessionMinutes: minutes,
          superAdminIpAllowlist: allowlist
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean),
        },
      });
      toast.success("Security settings saved.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save settings");
    }
  };

  return (
    <Section className="py-12">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Admins, roles &amp; permissions</h2>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={registerPasskey}>
            <Fingerprint className="mr-2 size-4" />
            Register Passkey
          </Button>
          <Button variant="silver" size="sm" onClick={load} disabled={loading}>
            {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
            Refresh
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <form className="panel space-y-3 p-6" onSubmit={grant}>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <UserCog className="size-4 text-neon" /> Add or edit admin access
          </h3>
          <Input
            value={uid}
            onChange={(e) => setUid(e.target.value)}
            placeholder="Firebase UID"
            aria-label="Firebase UID"
            required
          />
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Work email"
            aria-label="Admin email"
            required
          />
          <label className="block text-xs text-muted-foreground" htmlFor="admin-role">
            Role
          </label>
          <select
            id="admin-role"
            value={role}
            onChange={(e) => setRole(e.target.value as AdminRole)}
            className="w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm"
          >
            {ADMIN_ROLES.filter((r) => r !== "super_admin").map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">{ROLE_DESCRIPTION[role]}</p>
          <div className="space-y-2">
            <Label htmlFor="admin-role-note">Reason for this role change</Label>
            <Input id="admin-role-note" value={roleNote} onChange={(e) => setRoleNote(e.target.value)} minLength={4} maxLength={300} placeholder="e.g. Handle customer support tickets" required />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Additional task permissions</p>
            <p className="text-xs text-muted-foreground">Choose only the tasks this person needs. The role’s default permissions still apply.</p>
            <div className="grid max-h-64 gap-2 overflow-y-auto rounded-lg border border-border/50 p-3 sm:grid-cols-2">
              {ADMIN_PERMISSIONS.filter((permission) => permission !== "admins.manage").map((permission) => (
                <label key={permission} className="flex items-start gap-2 text-xs">
                  <input type="checkbox" checked={extraPermissions.includes(permission)} onChange={(e) => setExtraPermissions((current) => e.target.checked ? [...new Set([...current, permission])] : current.filter((value) => value !== permission))} />
                  <span>{PERMISSION_LABEL[permission]}</span>
                </label>
              ))}
            </div>
          </div>
          <Button type="submit" variant="hero" size="sm">
            Save role &amp; task permissions
          </Button>
        </form>

        <form className="panel space-y-3 p-6" onSubmit={saveSecurity}>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="size-4 text-neon" /> Admin security
          </h3>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={requireMfa}
              onChange={(e) => setRequireMfa(e.target.checked)}
            />
            Require multi-factor authentication
          </label>
          <div className="space-y-2">
            <label className="block text-xs text-muted-foreground" htmlFor="session-minutes">
              Session timeout (minutes)
            </label>
            <Input
              id="session-minutes"
              type="number"
              min={15}
              max={1440}
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value) || 120)}
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs text-muted-foreground" htmlFor="ip-allowlist">
              Super Admin IP allow-list (comma separated)
            </label>
            <Input
              id="ip-allowlist"
              value={allowlist}
              onChange={(e) => setAllowlist(e.target.value)}
              placeholder="203.0.113.4, 198.51.100.9"
            />
          </div>
          <Button type="submit" variant="hero" size="sm">
            Save security
          </Button>
        </form>
      </div>

      <div className="panel mt-4 overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-border/60 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3">Admin</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">MFA</th>
              <th className="px-4 py-3">Last review</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(data?.admins ?? []).map((a) => (
              <tr key={a.uid} className="border-b border-border/40 last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium">{a.email}</p>
                  <p className="text-xs text-muted-foreground">{a.uid}</p>
                </td>
                <td className="px-4 py-3">{ROLE_LABEL[a.role]}</td>
                <td className="px-4 py-3 text-xs">
                  {a.mfaEnrolled ? (
                    <span className="text-neon">Enrolled</span>
                  ) : (
                    <span className="text-destructive">Missing</span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {a.lastReviewedAt.slice(0, 10) || "—"}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="ghost" onClick={() => {
                      setUid(a.uid);
                      setEmail(a.email);
                      setRole(a.role);
                      setExtraPermissions((a.extraPermissions ?? []).filter((permission) => permission !== "admins.manage"));
                      setRoleNote(`Updated role and task permissions for ${a.email}`);
                    }}>Edit role</Button>
                    <Button size="sm" variant="ghost" onClick={() => review(a.uid)}>
                      Mark reviewed
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={a.revoked}
                      onClick={() => revoke(a.uid)}
                    >
                      {a.revoked ? "Revoked" : "Revoke"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && (data?.admins ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  Only the platform owner has admin access.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h3 className="mt-8 mb-3 text-sm font-semibold">Four-eyes approval requests</h3>
      <div className="panel p-0">
        {(data?.approvals ?? []).length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            No approval requests.
          </p>
        ) : (
          <ul className="divide-y divide-border/40 text-sm">
            {data!.approvals.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {r.action} → {r.target}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {r.requestedBy} · {r.status} · {r.reason}
                  </p>
                </div>
                {r.status === "pending" && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => decide(r.id, true)}>
                      Approve
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => decide(r.id, false)}>
                      Reject
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <h3 className="mt-8 mb-3 text-sm font-semibold">Active Admin Sessions</h3>
      <div className="panel overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-border/60 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3">User UID</th>
              <th className="px-4 py-3">IP Address</th>
              <th className="px-4 py-3">Last Active</th>
              <th className="px-4 py-3">Last Step-Up</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.uid} className="border-b border-border/40 last:border-0">
                <td className="px-4 py-3 text-xs font-mono">{s.uid}</td>
                <td className="px-4 py-3 text-xs">{s.ip}</td>
                <td className="px-4 py-3 text-xs">{s.lastActiveAt ? new Date(s.lastActiveAt).toLocaleString() : "—"}</td>
                <td className="px-4 py-3 text-xs">{s.lastStepUpAt ? new Date(s.lastStepUpAt).toLocaleString() : "—"}</td>
                <td className="px-4 py-3">
                  <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => revokeAdminSession(s.uid)}>
                    Revoke
                  </Button>
                </td>
              </tr>
            ))}
            {sessions.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  No active admin sessions tracked.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
