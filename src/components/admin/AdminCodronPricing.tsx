import { useEffect, useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminGetCodronPricing,
  adminSaveCodronPricing,
  adminCodronFastStart,
} from "@/lib/codron.functions";
import {
  CODRON_PRICE_KEYS,
  DEFAULT_CODRON_PRICING,
  type CodronPricingConfig,
} from "@/lib/codron-pricing";

async function idToken() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Administrator session expired.");
  return user.getIdToken();
}

type Row = { credits: string; enabled: boolean };

/** Admin editor for exact BQ-Codron workspace and agent prices (credits per unit). */
export function AdminCodronPricing() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<CodronPricingConfig | null>(null);
  const [rows, setRows] = useState<Record<string, Row>>({});

  const apply = (c: CodronPricingConfig) => {
    setConfig(c);
    setRows(
      Object.fromEntries(
        CODRON_PRICE_KEYS.map((k) => [
          k,
          {
            credits: String(c.items[k].credits),
            enabled: c.items[k].enabled,
          },
        ]),
      ),
    );
  };

  const load = async () => {
    setLoading(true);
    try {
      apply(await adminGetCodronPricing({ data: { idToken: await idToken() } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to load BQ-Codron prices.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const save = async () => {
    const items: Record<string, { credits: number; enabled: boolean }> = {};
    for (const k of CODRON_PRICE_KEYS) {
      const r = rows[k]!;
      const credits = Number(r.credits);
      if (!Number.isFinite(credits) || credits < 0) {
        toast.error(`Check the price for ${DEFAULT_CODRON_PRICING.items[k].label}.`);
        return;
      }
      items[k] = { credits, enabled: r.enabled };
    }
    setSaving(true);
    try {
      apply(
        await adminSaveCodronPricing({
          data: { idToken: await idToken(), items },
        }),
      );
      toast.success("BQ-Codron prices saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to save prices.");
    } finally {
      setSaving(false);
    }
  };

  const resetDefaults = () =>
    apply({
      ...DEFAULT_CODRON_PRICING,
      version: config?.version ?? 0,
      updatedAt: config?.updatedAt ?? "",
    });

  return (
    <>
      <Section
        title="BQ-Codron workspace pricing"
        description="Exact credits charged for coding workspaces and the BQ-Codron agent. Each price is charged exactly as entered; there is no multiplier. Turn an item off to make it free. Users never see this price list; they only see their balance. Web search inside BQ-Codron uses the normal web search price, and generated images use the normal image price. Screenshots, checks, tests, secrets, settings and versions are free."
      >
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading…
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-xs text-muted-foreground">
              Version {config?.version ?? 0}
              {config?.updatedAt
                ? ` · updated ${new Date(config.updatedAt).toLocaleString()}`
                : " · using defaults"}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2">Item</th>
                    <th>Credits per unit (exact)</th>
                    <th>Default</th>
                    <th>On</th>
                  </tr>
                </thead>
                <tbody>
                  {CODRON_PRICE_KEYS.map((k) => {
                    const d = DEFAULT_CODRON_PRICING.items[k];
                    const r = rows[k];
                    if (!r) return null;
                    return (
                      <tr key={k} className="border-t border-border align-top">
                        <td className="py-2 pr-3">
                          <div className="font-medium">{d.label}</div>
                          <div className="text-xs text-muted-foreground">{d.unit}</div>
                        </td>
                        <td className="pr-2">
                          <Input
                            value={r.credits}
                            onChange={(e) =>
                              setRows({ ...rows, [k]: { ...r, credits: e.target.value } })
                            }
                            className="w-44"
                            inputMode="decimal"
                          />
                        </td>
                        <td className="pr-2 pt-2 text-xs text-muted-foreground">
                          <div className="flex items-center gap-1.5">
                            <span>{d.enabled ? d.credits : "Free"}</span>
                            {(!r.enabled || Number(r.credits) === 0) && (
                              <Badge variant="secondary">Free now</Badge>
                            )}
                            {(String(d.credits) !== r.credits || d.enabled !== r.enabled) && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 px-1.5 text-xs"
                                onClick={() =>
                                  setRows({
                                    ...rows,
                                    [k]: { credits: String(d.credits), enabled: d.enabled },
                                  })
                                }
                              >
                                Use default
                              </Button>
                            )}
                          </div>
                        </td>
                        <td className="pt-2">
                          <Switch
                            checked={r.enabled}
                            onCheckedChange={(v) => setRows({ ...rows, [k]: { ...r, enabled: v } })}
                            aria-label={`Enable ${d.label}`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2">
              <Button onClick={save} disabled={saving}>
                {saving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                Save prices
              </Button>
              <Button variant="outline" onClick={resetDefaults} disabled={saving}>
                <RotateCcw className="mr-2 h-4 w-4" />
                Load defaults
              </Button>
            </div>
          </div>
        )}
      </Section>
      <AdminCodronFastStart />
    </>
  );
}

type FastStartItem = {
  template: string;
  title: string;
  state: string;
  error: string;
  enabled: boolean;
};

/** Admin: prebuilt images so heavy templates open with their tools already installed. */
function AdminCodronFastStart() {
  const [items, setItems] = useState<FastStartItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (action: "status" | "build" | "enable" | "disable", template?: string) => {
    setBusy(template ?? "all");
    try {
      const r = await adminCodronFastStart({
        data: { idToken: await idToken(), action, template },
      });
      setItems((r?.items ?? []) as FastStartItem[]);
      if (action === "build")
        toast.success("Image build started. It can take 10–30 minutes; refresh to check.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fast-start request failed.");
    } finally {
      setBusy(null);
    }
  };
  useEffect(() => {
    void run("status");
  }, []);
  return (
    <Section
      title="BQ-Codron fast start"
      description="Build a prebuilt image for heavy templates so new workspaces open in seconds instead of downloading tools. If an image is missing, workspaces fall back to normal setup automatically."
    >
      {!items ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          {items.map((it) => (
            <div
              key={it.template}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2"
            >
              <span className="font-medium">{it.title}</span>
              <Badge variant={it.state.toLowerCase() === "active" ? "default" : "secondary"}>
                {it.state}
              </Badge>
              {it.error && <span className="text-xs text-destructive">{it.error}</span>}
              <span className="ml-auto flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => void run("build", it.template)}
                >
                  {busy === it.template ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  Build image
                </Button>
                <Switch
                  checked={it.enabled}
                  disabled={busy !== null}
                  onCheckedChange={(v) => void run(v ? "enable" : "disable", it.template)}
                  aria-label={`Use fast start for ${it.title}`}
                />
              </span>
            </div>
          ))}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void run("status")}
            disabled={busy !== null}
          >
            <RotateCcw className="mr-1 h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      )}
    </Section>
  );
}
