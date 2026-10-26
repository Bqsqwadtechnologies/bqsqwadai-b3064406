/** Admin dashboard password: lock screen + owner settings card. */
import { useEffect, useState, type ReactNode } from "react";
import { KeyRound, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminPasscodeStatus, lockAdminDashboard, setAdminPasscode, unlockAdminDashboard } from "@/lib/admin-passcode.functions";

async function tok() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export function AdminPasscodeGate({ children }: { children: ReactNode }) {
  const [st, setSt] = useState<{ configured: boolean; unlocked: boolean } | null>(null);
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadStatus = async () => {
    setLoadError(null);
    try {
      setSt(await adminPasscodeStatus({ data: { idToken: await tok() } }));
    } catch (e) {
      setLoadError(msg(e));
    }
  };
  useEffect(() => { void loadStatus(); }, []);

  if (!st && loadError) return (
    <div className="mx-auto flex min-h-[60vh] max-w-sm flex-col justify-center px-4">
      <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
        <Lock className="size-8 text-primary" />
        <h1 className="text-xl font-semibold">Could not check admin password status</h1>
        <p className="text-sm text-muted-foreground">{loadError}</p>
        <Button type="button" variant="hero" className="w-full" onClick={() => void loadStatus()}>Try again</Button>
      </div>
    </div>
  );
  if (!st) return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="size-6 animate-spin" /></div>;
  if (st.unlocked) return <>{children}</>;
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-sm flex-col justify-center px-4">
      <form
        className="space-y-4 rounded-2xl border border-border bg-card p-6"
        onSubmit={async (e) => {
          e.preventDefault(); setBusy(true);
          try { await unlockAdminDashboard({ data: { idToken: await tok(), passcode: pass } }); setPass(""); setSt({ configured: true, unlocked: true }); }
          catch (err) { toast.error(msg(err)); } finally { setBusy(false); }
        }}
      >
        <Lock className="size-8 text-primary" />
        <h1 className="text-xl font-semibold">Admin dashboard locked</h1>
        <p className="text-sm text-muted-foreground">Enter the admin dashboard password. It stays unlocked on this account for 12 hours.</p>
        <Input type="password" autoFocus autoComplete="current-password" aria-label="Dashboard password" value={pass} onChange={(e) => setPass(e.target.value)} />
        <Button type="submit" variant="hero" className="w-full" disabled={busy || !pass}>{busy && <Loader2 className="mr-2 size-4 animate-spin" />}Unlock</Button>
      </form>
    </div>
  );
}

export function AdminPasscodeSettings() {
  const [st, setSt] = useState<{ configured: boolean; unlocked: boolean } | null>(null);
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [conf, setConf] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { void (async () => { try { setSt(await adminPasscodeStatus({ data: { idToken: await tok() } })); } catch { /* shown by gate */ } })(); }, []);
  const save = async (remove: boolean) => {
    if (!remove && next !== conf) { toast.error("The two new passwords don't match."); return; }
    setBusy(true);
    try { setSt(await setAdminPasscode({ data: { idToken: await tok(), current: cur || null, next: remove ? null : next } })); setCur(""); setNext(""); setConf(""); toast.success(remove ? "Dashboard password removed" : "Dashboard password saved"); }
    catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-2"><KeyRound className="size-5 text-primary" /><h3 className="font-semibold">Admin dashboard password</h3></div>
      <p className="text-sm text-muted-foreground">A second password every admin must enter before the dashboard opens, on top of their admin account and authenticator code. Only the owner or a super admin can change it. Five wrong tries lock it for 15 minutes.</p>
      <p className="text-sm">Status: <b>{st ? (st.configured ? "On" : "Off") : "…"}</b></p>
      <div className="grid gap-2 sm:grid-cols-3">
        {st?.configured && <Input type="password" placeholder="Current password" value={cur} onChange={(e) => setCur(e.target.value)} />}
        <Input type="password" placeholder="New password (8+ characters)" value={next} onChange={(e) => setNext(e.target.value)} />
        <Input type="password" placeholder="Repeat new password" value={conf} onChange={(e) => setConf(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="hero" disabled={busy || next.length < 8} onClick={() => void save(false)}>{st?.configured ? "Change password" : "Turn on password"}</Button>
        {st?.configured && <Button variant="destructive" disabled={busy || !cur} onClick={() => void save(true)}>Remove password</Button>}
        {st?.configured && <Button variant="ghost" onClick={async () => { await lockAdminDashboard({ data: { idToken: await tok() } }); window.location.reload(); }}>Lock now</Button>}
      </div>
    </section>
  );
}
