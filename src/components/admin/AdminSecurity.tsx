import { useState, useEffect } from "react";
import { 
  ShieldCheck, 
  ShieldAlert, 
  ShieldX, 
  Lock, 
  Settings, 
  Key, 
  Activity, 
  Users, 
  UserPlus, 
  FileText, 
  AlertOctagon,
  Power,
  RefreshCcw,
  Loader2,
  QrCode,
  CheckCircle2
} from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { getFirebaseAuth } from "@/lib/firebase";
import { 
  adminGetSecurityStatus, 
  adminToggleLockdown, 
  adminToggleMaintenance 
} from "@/lib/admin-learning.functions";
import { ConfirmSensitiveAction } from "./ConfirmSensitiveAction";

export function AdminSecurity() {
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [lockdownModal, setLockdownModal] = useState(false);
  const [maintenanceModal, setMaintenanceModal] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const user = getFirebaseAuth().currentUser;
      if (!user) return;
      const idToken = await user.getIdToken();
      const res = await adminGetSecurityStatus({ data: { idToken } });
      setStatus(res);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load security status");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleLockdown = async () => {
    try {
      const user = getFirebaseAuth().currentUser;
      if (!user) return;
      const idToken = await user.getIdToken();
      await adminToggleLockdown({ data: { idToken, enabled: !status.lockdown } });
      toast.success(`Emergency Lockdown ${!status.lockdown ? "activated" : "deactivated"}`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Lockdown toggle failed");
    }
  };

  const toggleMaintenance = async () => {
    try {
      const user = getFirebaseAuth().currentUser;
      if (!user) return;
      const idToken = await user.getIdToken();
      await adminToggleMaintenance({ data: { idToken, enabled: !status.maintenance } });
      toast.success(`Maintenance Mode ${!status.maintenance ? "enabled" : "disabled"}`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Maintenance toggle failed");
    }
  };

  if (loading && !status) {
    return (
      <Section className="flex items-center justify-center py-20">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </Section>
    );
  }

  const StatusIcon = status?.status === "Excellent" ? ShieldCheck : status?.status === "Warning" ? ShieldAlert : ShieldX;
  const statusColor = status?.status === "Excellent" ? "text-emerald-400" : status?.status === "Warning" ? "text-amber-400" : "text-destructive";

  return (
    <div className="space-y-6">
      <Section>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="panel p-6 flex flex-col items-center text-center space-y-4">
            <div className={`p-4 rounded-full bg-white/5 ${statusColor}`}>
              <StatusIcon className="size-12" />
            </div>
            <div>
              <h3 className="text-xl font-bold uppercase tracking-wider">Security Status</h3>
              <p className={`text-2xl font-black ${statusColor}`}>{status?.status || "Analyzing..."}</p>
            </div>
            <div className="w-full space-y-2">
              <div className="flex justify-between text-xs font-mono uppercase text-muted-foreground">
                <span>Security Integrity</span>
                <span>{status?.score || 0}%</span>
              </div>
              <Progress value={status?.score || 0} className="h-1.5" />
            </div>
          </div>

          <div className="md:col-span-2 panel p-6 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
              <AlertOctagon className="size-4" />
              Security Alerts & Issues
            </h3>
            <div className="space-y-3">
              {status?.issues?.length > 0 ? (
                status.issues.map((issue: string, i: number) => (
                  <div key={i} className="flex items-start gap-3 p-3 rounded bg-white/5 border border-white/10">
                    <AlertTriangle className="size-4 text-amber-500 mt-0.5" />
                    <p className="text-sm">{issue}</p>
                  </div>
                ))
              ) : (
                <div className="flex items-center gap-3 p-3 rounded bg-emerald-500/5 border border-emerald-500/10">
                  <ShieldCheck className="size-4 text-emerald-500" />
                  <p className="text-sm text-emerald-400">No critical security issues detected.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </Section>

      <Section>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="panel p-6 border-destructive/20 bg-destructive/5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold flex items-center gap-2 text-destructive">
                <Power className="size-5" />
                Emergency Lockdown
              </h3>
              <Badge variant={status?.lockdown ? "destructive" : "outline"}>
                {status?.lockdown ? "ACTIVE" : "INACTIVE"}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Immediately suspends all sensitive administrative operations, financial changes, and role updates. Only Super Admins can bypass or deactivate this state.
            </p>
            <Button 
              variant={status?.lockdown ? "secondary" : "destructive"} 
              className="w-full"
              onClick={() => setLockdownModal(true)}
            >
              {status?.lockdown ? "Deactivate Lockdown" : "Activate Emergency Lockdown"}
            </Button>
          </div>

          <div className="panel p-6 border-amber-500/20 bg-amber-500/5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold flex items-center gap-2 text-amber-500">
                <Settings className="size-5" />
                Maintenance Mode
              </h3>
              <Badge variant={status?.maintenance ? "default" : "outline"}>
                {status?.maintenance ? "ENABLED" : "DISABLED"}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Puts the public platform into maintenance mode. Normal users will see a maintenance screen. Admin functions remain available for troubleshooting.
            </p>
            <Button 
              variant={status?.maintenance ? "secondary" : "hero"} 
              className="w-full"
              onClick={() => setMaintenanceModal(true)}
            >
              {status?.maintenance ? "Disable Maintenance" : "Enable Maintenance Mode"}
            </Button>
          </div>
        </div>
      </Section>

      <Section>
        <div className="panel p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="font-bold flex items-center gap-2">
              <Key className="size-5 text-neon" />
              Two-Factor Authentication (MFA)
            </h3>
            <Badge variant={status?.mfaEnabled ? "default" : "outline"}>
              {status?.mfaEnabled ? "ENROLLED" : "NOT ENROLLED"}
            </Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Authenticator-based MFA adds a critical layer of security to your administrator account. 
                We recommend using a hardware key or a trusted authenticator app like Google Authenticator.
              </p>
              
              {!status?.mfaEnabled ? (
                <Button variant="hero" className="w-full gap-2" onClick={() => toast.info("Passkey enrollment is the preferred MFA method.")}>
                  <QrCode className="size-4" />
                  Enroll Authenticator
                </Button>
              ) : (
                <div className="flex items-center gap-2 text-emerald-400 text-sm font-medium p-3 rounded bg-emerald-500/5 border border-emerald-500/10">
                  <CheckCircle2 className="size-4" />
                  Your account is protected by hardware/biometric MFA.
                </div>
              )}
            </div>

            <div className="rounded-lg bg-white/5 p-4 border border-white/10 space-y-3">
              <h4 className="text-xs font-black uppercase tracking-widest text-muted-foreground">MFA Status</h4>
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Enrollment Date</span>
                  <span className="font-mono">{status?.mfaEnrolledAt ? new Date(status.mfaEnrolledAt).toLocaleDateString() : "N/A"}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Method</span>
                  <span>WebAuthn / Passkey</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section>
        <div className="panel p-0 overflow-hidden">
          <div className="p-4 border-b border-border/60 bg-white/5 flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">Security Infrastructure</h3>
            <Button variant="ghost" size="sm" onClick={load} className="size-8 p-0">
              <RefreshCcw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 divide-x divide-y divide-border/40">
            <SecurityTile icon={Lock} label="Authentication" status="Secure" />
            <SecurityTile icon={Key} label="Passkeys" status={status?.score > 90 ? "Active" : "Recommended"} />
            <SecurityTile icon={ShieldCheck} label="RBAC" status="Enforced" />
            <SecurityTile icon={Activity} label="Sessions" status="Monitored" />
            <SecurityTile icon={Users} label="Admin Users" status="Verified" />
            <SecurityTile icon={UserPlus} label="Invitations" status="Restricted" />
            <SecurityTile icon={FileText} label="Audit Logs" status="Immutable" />
            <SecurityTile icon={ShieldAlert} label="Alerts" status="Real-time" />
            <SecurityTile icon={Activity} label="Sensitive Actions" status="Step-up" />
            <SecurityTile icon={Lock} label="Data Protection" status="Encrypted" />
          </div>
        </div>
      </Section>

      <ConfirmSensitiveAction
        open={lockdownModal}
        onOpenChange={setLockdownModal}
        title={status?.lockdown ? "Deactivate Lockdown" : "Activate Emergency Lockdown"}
        description={status?.lockdown 
          ? "This will restore full administrative capabilities to all authorized users." 
          : "CRITICAL: This will freeze all sensitive operations across the entire platform. Only Super Admins will be able to perform management tasks."}
        confirmText={status?.lockdown ? "Deactivate" : "ACTIVATE LOCKDOWN"}
        confirmPhrase={status?.lockdown ? undefined : "ACTIVATE LOCKDOWN"}
        requireStepUp={true}
        onConfirm={toggleLockdown}
      />

      <ConfirmSensitiveAction
        open={maintenanceModal}
        onOpenChange={setMaintenanceModal}
        title={status?.maintenance ? "Disable Maintenance Mode" : "Enable Maintenance Mode"}
        description={status?.maintenance 
          ? "The public platform will be restored for all users." 
          : "The public platform will be taken offline for maintenance. Only administrators will have access."}
        confirmText={status?.maintenance ? "Disable" : "Enable Maintenance"}
        requireStepUp={true}
        onConfirm={toggleMaintenance}
      />
    </div>
  );
}

function SecurityTile({ icon: Icon, label, status }: { icon: any, label: string, status: string }) {
  return (
    <div className="p-4 flex flex-col gap-2 hover:bg-white/5 transition-colors">
      <Icon className="size-5 text-muted-foreground" />
      <div className="space-y-0.5">
        <p className="text-xs font-medium text-foreground">{label}</p>
        <p className="text-[10px] font-mono uppercase text-muted-foreground">{status}</p>
      </div>
    </div>
  );
}

function AlertTriangle(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}