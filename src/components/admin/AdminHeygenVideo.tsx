import { useCallback, useEffect, useState } from "react";
import { Loader2, Video } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import { heygenAdminSave, heygenAdminState } from "@/lib/heygen.functions";
import {
  HEYGEN_QUALITY_LABEL,
  type HeygenQuality,
} from "@/lib/heygen-catalog";

type State = Awaited<ReturnType<typeof heygenAdminState>>;

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("You are signed out.");
  return current.getIdToken();
}

/**
 * Avatar-video console: shared BQ credit rate and per-type availability. Every value is saved
 * through an administrator-verified server function and audit-logged.
 */
export function AdminHeygenVideo() {
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await heygenAdminState({ data: { idToken: await token() } });
      setState(res);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the avatar video console.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  type SavePatch = {
    types?: Array<{ id: string; active?: boolean; maxSeconds?: number }>;
    enabled?: boolean;
  };

  const save = async (patch: SavePatch) => {
    setSaving(true);
    try {
      const settings = await heygenAdminSave({ data: { idToken: await token(), ...patch } });
      setState((prev) => (prev ? { ...prev, settings } : prev));
      toast.success("Avatar video settings saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  const totals = state?.totals;
  const revenueCredits = totals?.creditsBilled ?? 0;

  return (
    <Section
      id="admin-avatar-video"
      eyebrow="Avatar video"
      title="Avatar & presenter video pricing"
      description="Video generation uses the shared BQ credit price configured in Admin Live Credit Pricing."
    >
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      ) : !state ? (
        <p className="text-sm text-muted-foreground">Console unavailable.</p>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/40 p-4">
            <div>
              <p className="flex items-center gap-2 font-medium">
                <Video className="size-4 text-neon" /> Avatar video generation
              </p>
              <p className="text-xs text-muted-foreground">
                {state.configured
                  ? "Provider credentials detected."
                  : "Provider credentials are missing — renders are blocked."}
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={state.settings.enabled}
                onCheckedChange={(checked) => void save({ enabled: checked })}
                disabled={saving}
              />
              {state.settings.enabled ? "Enabled" : "Disabled"}
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Completed renders", value: String(totals?.renders ?? 0) },
              { label: "Failed (refunded)", value: String(totals?.failed ?? 0) },
              { label: "Credits billed", value: String(revenueCredits) },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-border/60 bg-card/40 p-4">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-1 text-2xl font-semibold">{card.value}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {(totals?.secondsRendered ?? 0).toLocaleString()} seconds rendered
          </p>

          <div className="rounded-xl border border-border/60 bg-card/40 p-4">
            <p className="font-medium">Shared video generation rate</p>
            <p className="mt-1 text-2xl font-semibold">{state.settings.rates.standard.toLocaleString("en-US")} credits / second</p>
            <p className="mt-1 text-xs text-muted-foreground">All video quality tiers use the active video.generate rule. Change this rate in Admin Live Credit Pricing; this screen does not keep a separate price.</p>
          </div>

          <div className="space-y-3">
            <h3 className="font-medium">Video types</h3>
            <div className="space-y-3">
              {state.settings.types.map((type) => (
                <div
                  key={type.id}
                  className="rounded-xl border border-border/60 bg-card/40 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">{type.label}</p>
                      <p className="text-xs text-muted-foreground">
                        Tiers: {type.qualities.map((q) => HEYGEN_QUALITY_LABEL[q]).join(", ")} · max{" "}
                        {type.maxSeconds}s
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <Switch
                        checked={type.active}
                        onCheckedChange={(checked) =>
                          void save({ types: [{ id: type.id, active: checked }] })
                        }
                        disabled={saving}
                      />
                      {type.active ? "Available" : "Hidden"}
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="font-medium">Recent renders</h3>
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="min-w-full text-sm">
                <thead className="bg-card/60 text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left">When</th>
                    <th className="px-3 py-2 text-left">Type</th>
                    <th className="px-3 py-2 text-left">Tier</th>
                    <th className="px-3 py-2 text-right">Seconds</th>
                    <th className="px-3 py-2 text-right">Credits</th>
                    <th className="px-3 py-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {state.costs.map((row) => (
                    <tr key={row.id} className="border-t border-border/40">
                      <td className="px-3 py-2">{row.createdAt.slice(0, 16).replace("T", " ")}</td>
                      <td className="px-3 py-2">{row.typeId}</td>
                      <td className="px-3 py-2">
                        {HEYGEN_QUALITY_LABEL[row.quality as HeygenQuality] ?? row.quality}
                      </td>
                      <td className="px-3 py-2 text-right">{row.seconds}</td>
                      <td className="px-3 py-2 text-right">{row.credits}</td>
                      <td className="px-3 py-2">{row.status}</td>
                    </tr>
                  ))}
                  {state.costs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                        No avatar renders yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
