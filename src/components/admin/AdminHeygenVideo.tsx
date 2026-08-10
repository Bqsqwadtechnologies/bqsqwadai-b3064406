import { useCallback, useEffect, useState } from "react";
import { Loader2, Save, Video } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import { heygenAdminSave, heygenAdminState } from "@/lib/heygen.functions";
import {
  HEYGEN_QUALITIES,
  HEYGEN_QUALITY_LABEL,
  HEYGEN_QUALITY_NOTE,
  type HeygenQuality,
} from "@/lib/heygen-catalog";

type State = Awaited<ReturnType<typeof heygenAdminState>>;

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("You are signed out.");
  return current.getIdToken();
}

/**
 * Avatar-video console: credit rates per BQ quality tier, per-type
 * availability, and provider cost vs. credit revenue. Every value is saved
 * through an administrator-verified server function and audit-logged.
 */
export function AdminHeygenVideo() {
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [costs, setCosts] = useState<Record<string, { min: string; min4k: string }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await heygenAdminState({ data: { idToken: await token() } });
      setState(res);
      setRates(
        Object.fromEntries(HEYGEN_QUALITIES.map((q) => [q, String(res.settings.rates[q] ?? "")])),
      );
      setCosts(
        Object.fromEntries(
          res.settings.types.map((t) => [
            t.id,
            {
              min: t.providerUsdPerMinute === null ? "" : String(t.providerUsdPerMinute),
              min4k: t.providerUsdPerMinute4k === null ? "" : String(t.providerUsdPerMinute4k),
            },
          ]),
        ),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the avatar video console.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (patch: Parameters<typeof heygenAdminSave>[0]["data"] extends never ? never : {
    rates?: Partial<Record<HeygenQuality, number>>;
    types?: Array<{
      id: string;
      active?: boolean;
      maxSeconds?: number;
      providerUsdPerMinute?: number | null;
      providerUsdPerMinute4k?: number | null;
    }>;
    enabled?: boolean;
  }) => {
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

  const saveRates = async () => {
    const parsed: Partial<Record<HeygenQuality, number>> = {};
    for (const tier of HEYGEN_QUALITIES) {
      const value = Number(rates[tier]);
      if (!Number.isFinite(value) || value <= 0) {
        toast.error(`Enter a valid rate for ${HEYGEN_QUALITY_LABEL[tier]}.`);
        return;
      }
      parsed[tier] = value;
    }
    await save({ rates: parsed });
  };

  const saveTypeCost = async (id: string) => {
    const entry = costs[id];
    if (!entry) return;
    const toValue = (raw: string) => (raw.trim() === "" ? null : Number(raw));
    const min = toValue(entry.min);
    const min4k = toValue(entry.min4k);
    if ((min !== null && !Number.isFinite(min)) || (min4k !== null && !Number.isFinite(min4k))) {
      toast.error("Provider cost must be a number of US dollars per minute, or blank.");
      return;
    }
    await save({ types: [{ id, providerUsdPerMinute: min, providerUsdPerMinute4k: min4k }] });
  };

  const totals = state?.totals;
  const revenueCredits = totals?.creditsBilled ?? 0;

  return (
    <Section
      id="admin-avatar-video"
      eyebrow="Avatar video"
      title="Avatar & presenter video pricing"
      description="Credit rates, availability and provider cost tracking for HeyGen-backed renders."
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
              {
                label: "Provider spend",
                value: `$${(totals?.providerUsd ?? 0).toFixed(2)}`,
              },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-border/60 bg-card/40 p-4">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-1 text-2xl font-semibold">{card.value}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {(totals?.secondsRendered ?? 0).toLocaleString()} seconds rendered
            {totals?.unknownCostRenders
              ? ` · ${totals.unknownCostRenders} render(s) have no provider rate configured yet`
              : ""}
          </p>

          <div className="space-y-3">
            <h3 className="font-medium">BQ quality tiers — credits per second</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {HEYGEN_QUALITIES.map((tier) => (
                <div key={tier} className="rounded-xl border border-border/60 bg-card/40 p-4">
                  <p className="text-sm font-medium">{HEYGEN_QUALITY_LABEL[tier]}</p>
                  <p className="mb-2 text-xs text-muted-foreground">{HEYGEN_QUALITY_NOTE[tier]}</p>
                  <Input
                    inputMode="decimal"
                    value={rates[tier] ?? ""}
                    onChange={(e) => setRates((prev) => ({ ...prev, [tier]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
            <Button onClick={() => void saveRates()} disabled={saving}>
              {saving ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Save className="mr-2 size-4" />
              )}
              Save rates
            </Button>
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
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-xs text-muted-foreground">
                      Provider $/minute
                      <Input
                        className="mt-1"
                        inputMode="decimal"
                        placeholder="not set"
                        value={costs[type.id]?.min ?? ""}
                        onChange={(e) =>
                          setCosts((prev) => ({
                            ...prev,
                            [type.id]: { min: e.target.value, min4k: prev[type.id]?.min4k ?? "" },
                          }))
                        }
                      />
                    </label>
                    <label className="text-xs text-muted-foreground">
                      Provider $/minute at 4K
                      <Input
                        className="mt-1"
                        inputMode="decimal"
                        placeholder="not set"
                        value={costs[type.id]?.min4k ?? ""}
                        onChange={(e) =>
                          setCosts((prev) => ({
                            ...prev,
                            [type.id]: { min: prev[type.id]?.min ?? "", min4k: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <div className="flex items-end">
                      <Button
                        variant="outline"
                        onClick={() => void saveTypeCost(type.id)}
                        disabled={saving}
                      >
                        Save cost
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="font-medium">Recent renders — revenue vs. provider cost</h3>
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="min-w-full text-sm">
                <thead className="bg-card/60 text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left">When</th>
                    <th className="px-3 py-2 text-left">Type</th>
                    <th className="px-3 py-2 text-left">Tier</th>
                    <th className="px-3 py-2 text-right">Seconds</th>
                    <th className="px-3 py-2 text-right">Credits</th>
                    <th className="px-3 py-2 text-right">Provider $</th>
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
                      <td className="px-3 py-2 text-right">
                        {row.providerUsd === null ? "—" : `$${row.providerUsd.toFixed(2)}`}
                      </td>
                      <td className="px-3 py-2">{row.status}</td>
                    </tr>
                  ))}
                  {state.costs.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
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
