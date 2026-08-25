import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, ScrollText, Save } from "lucide-react";
import { toast } from "sonner";
import { getFirebaseAuth } from "@/lib/firebase";
import { getAdminConsentCenter, saveAdminConsentCopy } from "@/lib/consent.functions";

type Center = Awaited<ReturnType<typeof getAdminConsentCenter>>;

export function AdminConsentCenter() {
  const [data, setData] = useState<Center | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const token = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) throw new Error("Sign in as an administrator first.");
    return user.getIdToken();
  };

  const load = async () => {
    try {
      const res = await getAdminConsentCenter({ data: { idToken: await token() } });
      setData(res);
      setDraft({
        privacyTitle: res.copy.privacyTitle,
        privacyBody: res.copy.privacyBody,
        improvementTitle: res.copy.improvementTitle,
        improvementBody: res.copy.improvementBody,
        cookieTitle: res.copy.cookieTitle,
        cookieBody: res.copy.cookieBody,
      });
    } catch {
      toast.error("Failed to load the Privacy & Consent Center.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const unsub = getFirebaseAuth().onAuthStateChanged((user) => {
      if (user) void load();
      else setLoading(false);
    });
    return unsub;
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!data) return null;

  const t = data.totals;

  return (
    <div className="space-y-6">
      <Card className="panel">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ScrollText className="size-5 text-primary" />
            Privacy & Consent Center · policy v{data.copy.version}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3 lg:grid-cols-6">
          <Metric label="Users" value={t.users} />
          <Metric label="Policy accepted" value={t.privacyAccepted} />
          <Metric label="Improvement: yes" value={t.improvementAccepted} />
          <Metric label="Improvement: no" value={t.improvementRejected} />
          <Metric label="Undecided" value={t.improvementUndecided} />
          <Metric label="Audit events" value={t.auditEvents} />
        </CardContent>
      </Card>

      <Card className="panel">
        <CardHeader>
          <CardTitle className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
            Consent wording
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {(
            [
              ["privacyTitle", "privacyBody", "Privacy Policy (required)"],
              ["improvementTitle", "improvementBody", "AI improvement (optional, default off)"],
              ["cookieTitle", "cookieBody", "Cookies"],
            ] as const
          ).map(([titleKey, bodyKey, label]) => (
            <div key={titleKey} className="space-y-2 rounded-lg border border-border/60 p-3">
              <Label className="text-xs tracking-wider uppercase">{label}</Label>
              <Input
                value={draft[titleKey] ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, [titleKey]: e.target.value }))}
              />
              <Textarea
                className="min-h-28"
                value={draft[bodyKey] ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, [bodyKey]: e.target.value }))}
              />
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Publishing bumps the policy version, snapshots the previous wording for audit, and asks
            every user to accept the new Privacy Policy again.
          </p>
          <Button
            variant="hero"
            size="sm"
            disabled={saving}
            onClick={() =>
              void (async () => {
                setSaving(true);
                try {
                  await saveAdminConsentCopy({ data: { idToken: await token(), ...draft } });
                  await load();
                  toast.success("New consent wording published.");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Publishing failed.");
                } finally {
                  setSaving(false);
                }
              })()
            }
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Publish new version
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <p className="text-[10px] tracking-wider text-muted-foreground uppercase">{label}</p>
      <p className="text-lg font-bold">{value.toLocaleString()}</p>
    </div>
  );
}
