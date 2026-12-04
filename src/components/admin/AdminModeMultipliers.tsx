import { useEffect, useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminGetModeMultipliers, adminSaveModeMultipliers } from "@/lib/pricing-modes.functions";
import {
  CONSUMER_FEATURE_LABELS,
  CONSUMER_FEATURE_MODES,
  DEFAULT_ADVANCED_MODE_MULTIPLIER,
  PRICING_MODES,
  PRICING_MODE_LABELS,
  type PricingMode,
} from "@/lib/pricing-modes";

const ADVANCED_MODES = PRICING_MODES.filter((mode) => mode !== "standard") as PricingMode[];

async function idToken() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Administrator session expired.");
  return user.getIdToken();
}

const parse = (text: string): number | null => {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
};

/**
 * Administrator editor for consumer pricing-mode multipliers. Standard mode is
 * always 1×. Advanced modes default to 3× of measured token cost. One shared
 * document drives the website, the Cloudflare Worker and Android.
 */
export function AdminModeMultipliers() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const [updatedAt, setUpdatedAt] = useState("");
  const [defaults, setDefaults] = useState<Record<string, string>>({});
  const [features, setFeatures] = useState<Record<string, Record<string, string>>>({});

  const load = async () => {
    setLoading(true);
    try {
      const result = await adminGetModeMultipliers({ data: { idToken: await idToken() } });
      const d: Record<string, string> = {};
      for (const mode of ADVANCED_MODES) {
        const value = (result.config.defaults as Record<string, number | undefined>)[mode];
        d[mode] = String(typeof value === "number" ? value : DEFAULT_ADVANCED_MODE_MULTIPLIER);
      }
      const f: Record<string, Record<string, string>> = {};
      for (const [feature, modes] of Object.entries(CONSUMER_FEATURE_MODES)) {
        f[feature] = {};
        for (const mode of modes) {
          if (mode === "standard") continue;
          const value = (
            result.config.features as Record<string, Record<string, number | undefined>>
          )[feature]?.[mode];
          f[feature][mode] = typeof value === "number" ? String(value) : "";
        }
      }
      setDefaults(d);
      setFeatures(f);
      setVersion(result.config.version);
      setUpdatedAt(result.config.updatedAt);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load multipliers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const save = async () => {
    const outDefaults: Record<string, number> = {};
    for (const mode of ADVANCED_MODES) {
      const value = parse(defaults[mode] ?? "");
      if (value === null || Number.isNaN(value) || value < 1 || value > 100) {
        toast.error(`${PRICING_MODE_LABELS[mode]} default must be between 1 and 100.`);
        return;
      }
      outDefaults[mode] = value;
    }
    const outFeatures: Record<string, Record<string, number>> = {};
    for (const [feature, modes] of Object.entries(features)) {
      for (const [mode, text] of Object.entries(modes)) {
        const value = parse(text);
        if (value === null) continue;
        if (Number.isNaN(value) || value < 1 || value > 100) {
          toast.error(
            `${CONSUMER_FEATURE_LABELS[feature] ?? feature} · ${PRICING_MODE_LABELS[mode as PricingMode]} must be between 1 and 100, or blank to use the default.`,
          );
          return;
        }
        (outFeatures[feature] ??= {})[mode] = value;
      }
    }
    setSaving(true);
    try {
      const result = await adminSaveModeMultipliers({
        data: { idToken: await idToken(), defaults: outDefaults, features: outFeatures },
      });
      toast.success(`Multipliers saved (version ${result.version}).`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section
      eyebrow="BQ Sqwad AI · Consumer billing"
      title="Pricing-mode multipliers"
      description="Standard mode always charges 1× the measured token cost. Advanced modes (deep, advanced, exam, research, simulation, analysis) multiply the measured token cost; the default is 3×. Leave a feature field blank to use the mode default. Website, Cloudflare Worker and Android read the same setting."
    >
      {loading ? (
        <div className="panel p-5">
          <Loader2 className="inline size-4 animate-spin" /> Loading…
        </div>
      ) : (
        <div className="space-y-5">
          <div className="panel space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Mode defaults</h3>
              <Badge variant="secondary">
                Version {version}
                {updatedAt ? ` · ${new Date(updatedAt).toLocaleString()}` : ""}
              </Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {ADVANCED_MODES.map((mode) => (
                <label key={mode} className="space-y-1 text-xs">
                  <span className="text-muted-foreground">{PRICING_MODE_LABELS[mode]} ×</span>
                  <Input
                    inputMode="decimal"
                    value={defaults[mode] ?? ""}
                    onChange={(e) => setDefaults((old) => ({ ...old, [mode]: e.target.value }))}
                  />
                </label>
              ))}
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {Object.entries(CONSUMER_FEATURE_MODES).map(([feature, modes]) => {
              const editable = modes.filter((mode) => mode !== "standard");
              return (
                <div key={feature} className="panel space-y-3 p-4">
                  <div className="flex items-center justify-between">
                    <b>{CONSUMER_FEATURE_LABELS[feature] ?? feature}</b>
                    <span className="text-xs text-muted-foreground">Standard 1×</span>
                  </div>
                  {editable.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Standard mode only.</p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-3">
                      {editable.map((mode) => (
                        <label key={mode} className="space-y-1 text-xs">
                          <span className="text-muted-foreground">
                            {PRICING_MODE_LABELS[mode]} × (default{" "}
                            {defaults[mode] || DEFAULT_ADVANCED_MODE_MULTIPLIER})
                          </span>
                          <Input
                            inputMode="decimal"
                            placeholder="Default"
                            value={features[feature]?.[mode] ?? ""}
                            onChange={(e) =>
                              setFeatures((old) => ({
                                ...old,
                                [feature]: { ...(old[feature] ?? {}), [mode]: e.target.value },
                              }))
                            }
                          />
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={saving} onClick={() => void save()}>
              {saving ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Save className="mr-2 size-4" />
              )}
              Save multipliers
            </Button>
            <Button variant="outline" disabled={saving} onClick={() => void load()}>
              <RotateCcw className="mr-2 size-4" />
              Discard changes
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}
