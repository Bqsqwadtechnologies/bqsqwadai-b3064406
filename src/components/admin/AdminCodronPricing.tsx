import { useEffect, useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminGetCodronPricing, adminSaveCodronPricing } from "@/lib/codron.functions";
import { CODRON_PRICE_KEYS, CODRON_TARGET_MARGIN, DEFAULT_CODRON_PRICING, creditsForMargin, marginOf, type CodronPricingConfig } from "@/lib/codron-pricing";

async function idToken() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Administrator session expired.");
  return user.getIdToken();
}

type Row = { credits: string; providerUsd: string; enabled: boolean };

/** Admin editor for BQ-Codron workspace and agent prices with live margin check. */
export function AdminCodronPricing() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<CodronPricingConfig | null>(null);
  const [net, setNet] = useState("");
  const [rows, setRows] = useState<Record<string, Row>>({});

  const apply = (c: CodronPricingConfig) => {
    setConfig(c);
    setNet(String(c.netUsdPerCredit));
    setRows(Object.fromEntries(CODRON_PRICE_KEYS.map((k) => [k, {
      credits: String(c.items[k].credits), providerUsd: String(c.items[k].providerUsd), enabled: c.items[k].enabled,
    }])));
  };

  const load = async () => {
    setLoading(true);
    try { apply(await adminGetCodronPricing({ data: { idToken: await idToken() } })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Unable to load BQ-Codron prices."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const save = async () => {
    const netValue = Number(net);
    if (!(netValue > 0)) { toast.error("Net USD per credit must be above zero."); return; }
    const items: Record<string, { credits: number; providerUsd: number; enabled: boolean }> = {};
    for (const k of CODRON_PRICE_KEYS) {
      const r = rows[k]!; const credits = Number(r.credits); const providerUsd = Number(r.providerUsd);
      if (!Number.isFinite(credits) || credits < 0 || !Number.isFinite(providerUsd) || providerUsd < 0) {
        toast.error(`Check the numbers for ${DEFAULT_CODRON_PRICING.items[k].label}.`); return;
      }
      items[k] = { credits, providerUsd, enabled: r.enabled };
    }
    setSaving(true);
    try { apply(await adminSaveCodronPricing({ data: { idToken: await idToken(), netUsdPerCredit: netValue, items } })); toast.success("BQ-Codron prices saved."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Unable to save prices."); }
    finally { setSaving(false); }
  };

  const resetDefaults = () => apply({ ...DEFAULT_CODRON_PRICING, version: config?.version ?? 0, updatedAt: config?.updatedAt ?? "" });

  return (
    <Section title="BQ-Codron workspace pricing" description={`Credits charged for coding workspaces and the BQ-Codron agent. Target: at least ${CODRON_TARGET_MARGIN}× provider cost. Saving below 1× (a loss) is blocked.`}>
      {loading ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="block text-xs text-muted-foreground">Lowest net USD received per credit (after store fees)</span>
              <Input value={net} onChange={(e) => setNet(e.target.value)} className="mt-1 w-40" inputMode="decimal" />
            </label>
            <span className="text-xs text-muted-foreground">Version {config?.version ?? 0}{config?.updatedAt ? ` · updated ${new Date(config.updatedAt).toLocaleString()}` : " · using defaults"}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr><th className="py-2">Item</th><th>Credits</th><th>Provider cost (USD)</th><th>Margin</th><th>Suggested (10×)</th><th>On</th></tr>
              </thead>
              <tbody>
                {CODRON_PRICE_KEYS.map((k) => {
                  const d = DEFAULT_CODRON_PRICING.items[k]; const r = rows[k]; if (!r) return null;
                  const netValue = Number(net) || DEFAULT_CODRON_PRICING.netUsdPerCredit;
                  const m = marginOf({ credits: Number(r.credits) || 0, providerUsd: Number(r.providerUsd) || 0 }, netValue);
                  const suggested = creditsForMargin(Number(r.providerUsd) || 0, netValue);
                  return (
                    <tr key={k} className="border-t border-border align-top">
                      <td className="py-2 pr-3"><div className="font-medium">{d.label}</div><div className="text-xs text-muted-foreground">{d.unit}</div></td>
                      <td className="pr-2"><Input value={r.credits} onChange={(e) => setRows({ ...rows, [k]: { ...r, credits: e.target.value } })} className="w-28" inputMode="decimal" /></td>
                      <td className="pr-2"><Input value={r.providerUsd} onChange={(e) => setRows({ ...rows, [k]: { ...r, providerUsd: e.target.value } })} className="w-32" inputMode="decimal" /></td>
                      <td className="pr-2 pt-2">
                        <Badge variant={m >= CODRON_TARGET_MARGIN ? "default" : "destructive"}>{Number.isFinite(m) ? `${m.toFixed(1)}×` : "∞"}</Badge>
                      </td>
                      <td className="pr-2 pt-2 text-xs">
                        <button className="underline" onClick={() => setRows({ ...rows, [k]: { ...r, credits: String(Number(suggested.toPrecision(3))) } })}>{suggested ? suggested.toPrecision(3) : "—"}</button>
                      </td>
                      <td className="pt-2"><Switch checked={r.enabled} onCheckedChange={(v) => setRows({ ...rows, [k]: { ...r, enabled: v } })} aria-label={`Enable ${d.label}`} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save prices</Button>
            <Button variant="outline" onClick={resetDefaults} disabled={saving}><RotateCcw className="mr-2 h-4 w-4" />Load defaults</Button>
          </div>
        </div>
      )}
    </Section>
  );
}
