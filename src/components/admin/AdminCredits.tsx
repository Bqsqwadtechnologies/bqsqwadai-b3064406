import { useCallback, useEffect, useState } from "react";
import {
  Coins,
  Loader2,
  Receipt,
  Save,
  Video,
  Camera,
  Tag,
  RefreshCw,
  Music,
  ImageIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminAdjustCredits,
  adminAiUsageLog,
  adminManagePurchase,
  adminReconciliation,
  adminSimulateCredits,
  getCreditAdminState,
  savePricingConfig,
  saveDailyFreeCreditsConfig,
} from "@/lib/admin-credits.functions";
import {
  VIDEO_LENGTHS,
  VIDEO_TIERS,
  formatPrice,
  type PricingConfig,
  type Promotion,
} from "@/lib/pricing";
import {
  QUALITY_LEVELS,
  QUALITY_LABEL,
  DEFAULT_QUALITY_PRICING,
  type QualityLevel,
  type QualityPricing,
} from "@/lib/quality-pricing";

type State = Awaited<ReturnType<typeof getCreditAdminState>>;

export function AdminCredits() {
  const [state, setState] = useState<State | null>(null);
  const [pricing, setPricing] = useState<PricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [grantUid, setGrantUid] = useState("");
  const [grantAmount, setGrantAmount] = useState("100");
  const [grantReason, setGrantReason] = useState("");
  const [dailyConfig, setDailyConfig] = useState({ enabled: true, credits: 1, timeZone: "Africa/Lagos", renewalTime: "00:00" });
  const [savingDailyConfig, setSavingDailyConfig] = useState(false);

  const load = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setLoading(true);
    try {
      const idToken = await current.getIdToken();
      const next = await getCreditAdminState({ data: { idToken } });
      setState(next);
      setPricing(next.pricing as PricingConfig);
      setDailyConfig(next.dailyFreeCredits);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load credit console.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current || !pricing) return;
    setSaving(true);
    try {
      const idToken = await current.getIdToken();
      await savePricingConfig({
        data: { idToken, pricing: pricing as unknown as Record<string, unknown> },
      });
      toast.success("Pricing saved — live for all users immediately.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save pricing.");
    } finally {
      setSaving(false);
    }
  };

  const saveDaily = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    if (!Number.isInteger(dailyConfig.credits) || dailyConfig.credits < 0 || dailyConfig.credits > 1) {
      toast.error("Daily free credit must be 0 or 1.");
      return;
    }
    setSavingDailyConfig(true);
    try {
      const idToken = await current.getIdToken();
      await saveDailyFreeCreditsConfig({ data: { idToken, ...dailyConfig } });
      toast.success("Daily free-credit allowance saved for Android and website users.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save daily free credits.");
    } finally {
      setSavingDailyConfig(false);
    }
  };

  const adjust = async (action: "grant" | "remove") => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    const credits = Number(grantAmount);
    if (!grantUid.trim() || !Number.isFinite(credits) || credits < 1) {
      toast.error("Enter a user ID and a credit amount.");
      return;
    }
    if (grantReason.trim().length < 4) {
      toast.error("Every credit adjustment needs a mandatory business reason.");
      return;
    }
    try {
      const idToken = await current.getIdToken();
      await adminAdjustCredits({
        data: {
          idToken,
          uid: grantUid.trim(),
          action,
          credits: Math.round(credits),
          reason: grantReason.trim(),
          idempotencyKey: `${grantUid.trim()}-${action}-${Math.round(credits)}-${Date.now()}`,
        },
      });
      setGrantReason("");
      toast.success(`${action === "grant" ? "Granted" : "Removed"} ${credits} credits.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Adjustment failed.");
    }
  };

  const managePurchase = async (purchaseId: string, action: "complete" | "refund" | "fail") => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    try {
      const idToken = await current.getIdToken();
      await adminManagePurchase({ data: { idToken, purchaseId, action } });
      toast.success("Order updated.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Order update failed.");
    }
  };

  if (loading || !state || !pricing) {
    return (
      <Section title="Credit economy">
        <div className="flex justify-center py-10">
          <Loader2 className="size-5 animate-spin text-neon" />
        </div>
      </Section>
    );
  }

  const update = (patch: Partial<PricingConfig>) => setPricing({ ...pricing, ...patch });

  return (
    <>
      <Section title="Credit economy" className="pt-0">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Revenue" value={formatPrice(state.totals.revenue, state.totals.currency)} />
          <Stat label="Credits sold" value={state.totals.creditsSold.toLocaleString()} />
          <Stat label="Credits spent" value={state.totals.creditsSpent.toLocaleString()} />
          <Stat label="Pending orders" value={String(state.totals.pendingOrders)} />
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="panel p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Coins className="size-4 text-neon" /> Give, remove or refund credits
            </h3>
            <div className="flex flex-wrap gap-2">
              <Input
                value={grantUid}
                onChange={(e) => setGrantUid(e.target.value)}
                placeholder="User ID (uid)"
                aria-label="User ID"
                className="max-w-[240px]"
              />
              <Input
                value={grantAmount}
                onChange={(e) => setGrantAmount(e.target.value)}
                inputMode="numeric"
                placeholder="Credits"
                aria-label="Credit amount"
                className="max-w-[120px]"
              />
              <Input
                value={grantReason}
                onChange={(e) => setGrantReason(e.target.value)}
                placeholder="Business reason (mandatory)"
                aria-label="Reason for the adjustment"
                className="max-w-[260px]"
              />
              <Button size="sm" variant="hero" onClick={() => void adjust("grant")}>
                Give
              </Button>
              <Button size="sm" variant="silver" onClick={() => void adjust("remove")}>
                Remove
              </Button>
            </div>
          </div>

          <div className="panel p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Camera className="size-4 text-neon" /> Live Camera usage
            </h3>
            <p className="text-sm text-muted-foreground">
              {state.camera.sessions} sessions · {Math.round(state.camera.seconds / 60)} minutes ·{" "}
              {state.camera.credits.toLocaleString()} credits spent · average{" "}
              {state.camera.averageSeconds}s per session.
            </p>
          </div>
        </div>
      </Section>

      {/* Feature pricing */}
      <Section title="Feature pricing" className="pt-0">
        <div className="panel p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {pricing.features.map((f, index) => (
              <div
                key={f.id}
                className="flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2"
              >
                <span className="flex-1 truncate text-sm">{f.label}</span>
                <Input
                  value={String(f.credits)}
                  inputMode="decimal"
                  step="0.0000001"
                  aria-label={`${f.label} credits`}
                  className="h-8 w-20"
                  onChange={(e) => {
                    const features = [...pricing.features];
                    features[index] = { ...f, credits: Math.max(0, Number(e.target.value) || 0) };
                    update({ features });
                  }}
                />
                <Switch
                  checked={f.enabled}
                  aria-label={`Enable ${f.label}`}
                  onCheckedChange={(enabled) => {
                    const features = [...pricing.features];
                    features[index] = { ...f, enabled };
                    update({ features });
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* Quality-based pricing */}
      <Section title="Quality pricing" className="pt-0">
        <div className="panel p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Credits per second (per operation for AI Image Editing) charged at each output quality
              level. Higher quality costs more credits.
            </p>
            <Button
              size="sm"
              variant="silver"
              onClick={() => update({ quality: DEFAULT_QUALITY_PRICING })}
            >
              <RefreshCw className="mr-2 size-4" />
              Reset to defaults
            </Button>
          </div>
          <div className="space-y-6">
            <QualityRateRow
              icon={<Camera className="size-4 text-neon" />}
              title="Live Camera (credits/sec)"
              rates={pricing.quality.camera}
              defaults={DEFAULT_QUALITY_PRICING.camera}
              onChange={(rates) => update({ quality: { ...pricing.quality, camera: rates } })}
            />
            <QualityRateRow
              icon={<Video className="size-4 text-neon" />}
              title="AI Video Editing (credits/sec)"
              rates={pricing.quality.videoEdit}
              defaults={DEFAULT_QUALITY_PRICING.videoEdit}
              onChange={(rates) => update({ quality: { ...pricing.quality, videoEdit: rates } })}
            />
            <QualityRateRow
              icon={<Music className="size-4 text-neon" />}
              title="AI Music (credits/sec)"
              rates={pricing.quality.music}
              defaults={DEFAULT_QUALITY_PRICING.music}
              onChange={(rates) => update({ quality: { ...pricing.quality, music: rates } })}
            />
            <QualityRateRow
              icon={<ImageIcon className="size-4 text-neon" />}
              title="AI Image Editing (credits/operation)"
              rates={pricing.quality.imageEdit}
              defaults={DEFAULT_QUALITY_PRICING.imageEdit}
              onChange={(rates) => update({ quality: { ...pricing.quality, imageEdit: rates } })}
            />
          </div>
        </div>
      </Section>

      {/* Video + camera + limits */}
      <Section title="Video, camera and free limits" className="pt-0">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Video className="size-4 text-neon" /> AI video pricing (credits)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1">Quality</th>
                    {VIDEO_LENGTHS.map((s) => (
                      <th key={s} className="py-1">
                        {s}s
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {VIDEO_TIERS.map((tier) => (
                    <tr key={tier}>
                      <td className="py-1 pr-2 capitalize">{tier}</td>
                      {VIDEO_LENGTHS.map((s) => (
                        <td key={s} className="py-1 pr-2">
                          <Input
                            value={String(pricing.video[tier]?.[String(s)] ?? 0)}
                            inputMode="numeric"
                            aria-label={`${tier} ${s} seconds`}
                            className="h-8 w-24"
                            onChange={(e) =>
                              update({
                                video: {
                                  ...pricing.video,
                                  [tier]: {
                                    ...pricing.video[tier],
                                    [String(s)]: Math.max(0, Number(e.target.value) || 0),
                                  },
                                },
                              })
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="mt-3 block text-xs text-muted-foreground">
              Maximum video length (seconds)
              <Input
                value={String(pricing.maxVideoSeconds)}
                inputMode="numeric"
                className="mt-1 h-8 w-28"
                onChange={(e) =>
                  update({ maxVideoSeconds: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </label>
          </div>

          <div className="space-y-4">
            <div className="panel p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <Camera className="size-4 text-neon" /> Live Camera settings
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumField
                  label="Max session minutes"
                  value={pricing.camera.maxSessionMinutes}
                  onChange={(v) => update({ camera: { ...pricing.camera, maxSessionMinutes: v } })}
                />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Per-second cost is set once in <strong>Quality pricing → Live Camera</strong> above,
                so the pricing page, the app and billing always agree.
              </p>
              <label className="mt-3 flex items-center gap-2 text-sm">
                <Switch
                  checked={pricing.camera.enabled}
                  aria-label="Enable Live Camera"
                  onCheckedChange={(enabled) => update({ camera: { ...pricing.camera, enabled } })}
                />
                Live Camera enabled
              </label>
            </div>

            <div className="panel p-4">
              <h3 className="mb-3 text-sm font-semibold">Daily free credits</h3>
              <p className="mb-3 text-xs text-muted-foreground">
                One shared free credit per day for accounts that have never purchased credits or subscribed. An upload or a generation consumes that credit. Purchased accounts do not receive the daily free credit.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={dailyConfig.enabled} onCheckedChange={(enabled) => setDailyConfig((current) => ({ ...current, enabled }))} />
                  Enable daily free credits
                </label>
                <label className="text-xs text-muted-foreground">
                  Credits per day (0–1)
                  <Input type="number" min="0" max="1" step="1" value={String(dailyConfig.credits)} className="mt-1 h-8" onChange={(e) => setDailyConfig((current) => ({ ...current, credits: Number(e.target.value) }))} />
                </label>
                <label className="text-xs text-muted-foreground">
                  Time zone
                  <Input value={dailyConfig.timeZone} className="mt-1 h-8" placeholder="Africa/Lagos" onChange={(e) => setDailyConfig((current) => ({ ...current, timeZone: e.target.value }))} />
                </label>
                <label className="text-xs text-muted-foreground">
                  Daily renewal time (24-hour)
                  <Input value={dailyConfig.renewalTime} className="mt-1 h-8" placeholder="00:00" onChange={(e) => setDailyConfig((current) => ({ ...current, renewalTime: e.target.value }))} />
                </label>
              </div>
              <Button size="sm" className="mt-3" onClick={() => void saveDaily()} disabled={savingDailyConfig}>
                {savingDailyConfig ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}
                Save daily allowance
              </Button>
            </div>

            <div className="panel p-4">
              <h3 className="mb-3 text-sm font-semibold">Separate free daily limits</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <NumField
                  label="Image analysis"
                  value={pricing.dailyLimits.imageAnalysis}
                  onChange={(v) =>
                    update({ dailyLimits: { ...pricing.dailyLimits, imageAnalysis: v } })
                  }
                />
                <NumField
                  label="Homework help"
                  value={pricing.dailyLimits.homeworkHelp}
                  onChange={(v) =>
                    update({ dailyLimits: { ...pricing.dailyLimits, homeworkHelp: v } })
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* Packages, subscriptions, promotions */}
      <Section title="Subscription plans and promotions" className="pt-0">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel p-4">
            <h3 className="mb-3 text-sm font-semibold">Single source of truth</h3>
            <p className="text-xs text-muted-foreground">
              BQ Sqwad AI sells subscriptions only — Daily, Weekly, Monthly and Yearly. There are no
              one-time credits and no bonus credits: a plan grants exactly the allowance shown. The
              values saved here drive the pricing page, checkout, entitlements and the credit
              engine. Past purchases stay in the customer&apos;s history and are unaffected.
            </p>
          </div>

          <div className="panel p-4">
            <h3 className="mb-3 text-sm font-semibold">Subscription plans</h3>
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {pricing.subscriptions.map((s, index) => (
                <div key={s.id} className="space-y-2 rounded-lg border border-border/50 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-24 truncate text-xs text-muted-foreground">{s.period}</span>
                  <Input
                    value={s.name}
                    aria-label={`${s.id} name`}
                    className="h-8 w-40"
                    onChange={(e) => {
                      const subscriptions = [...pricing.subscriptions];
                      subscriptions[index] = { ...s, name: e.target.value };
                      update({ subscriptions });
                    }}
                  />
                  <Input
                    value={String(s.price)}
                    aria-label={`${s.id} price`}
                    className="h-8 w-24"
                    onChange={(e) => {
                      const subscriptions = [...pricing.subscriptions];
                      subscriptions[index] = {
                        ...s,
                        price: Math.max(0, Number(e.target.value) || 0),
                      };
                      update({ subscriptions });
                    }}
                  />
                  <Input
                    value={String(s.credits)}
                    aria-label={`${s.id} credits`}
                    className="h-8 w-24"
                    onChange={(e) => {
                      const subscriptions = [...pricing.subscriptions];
                      subscriptions[index] = {
                        ...s,
                        credits: Math.max(0, Number(e.target.value) || 0),
                      };
                      update({ subscriptions });
                    }}
                  />
                  <Switch
                    checked={s.enabled}
                    aria-label={`Enable ${s.id}`}
                    onCheckedChange={(enabled) => {
                      const subscriptions = [...pricing.subscriptions];
                      subscriptions[index] = { ...s, enabled };
                      update({ subscriptions });
                    }}
                  />
                </div>
                <Input
                  value={s.description ?? ""}
                  aria-label={`${s.id} description`}
                  placeholder="Plan description shown on the card"
                  className="h-8"
                  onChange={(e) => {
                    const subscriptions = [...pricing.subscriptions];
                    subscriptions[index] = { ...s, description: e.target.value };
                    update({ subscriptions });
                  }}
                />
                <Input aria-label={`${s.id} included usage features`} placeholder="Included usage feature IDs (chat, image-basic…)" value={(s.includedFeatures ?? []).join(", ")} onChange={(e) => { const subscriptions = [...pricing.subscriptions]; subscriptions[index] = { ...s, includedFeatures: e.target.value.split(",").map((v) => v.trim()).filter(Boolean) }; update({ subscriptions }); }} />
                </div>
              ))}
            </div>
          </div>

          <div className="panel p-4 lg:col-span-2">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Tag className="size-4 text-neon" /> Promotions and discount codes
            </h3>
            <div className="space-y-2">
              {pricing.promotions.map((promo, index) => (
                <div key={promo.id} className="flex flex-wrap items-center gap-2">
                  <Input
                    value={promo.code}
                    aria-label="Promo code"
                    className="h-8 w-36"
                    onChange={(e) => updatePromo(index, { code: e.target.value.toUpperCase() })}
                  />
                  <Input
                    value={String(promo.discountPercent)}
                    aria-label="Discount percent"
                    className="h-8 w-24"
                    onChange={(e) =>
                      updatePromo(index, {
                        discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                      })
                    }
                  />
                  <Switch
                    checked={promo.enabled}
                    aria-label="Enable promotion"
                    onCheckedChange={(enabled) => updatePromo(index, { enabled })}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      update({ promotions: pricing.promotions.filter((_, i) => i !== index) })
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
            <Button
              size="sm"
              variant="silver"
              className="mt-3"
              onClick={() =>
                update({
                  promotions: [
                    ...pricing.promotions,
                    {
                      id: `promo-${Date.now().toString(36)}`,
                      code: "BQ10",
                      discountPercent: 10,
                      enabled: true,
                    },
                  ],
                })
              }
            >
              Add promotion
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              Fields are code · discount %. Promotions can discount a price; they never grant credits.
            </p>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          <Button variant="hero" onClick={() => void save()} disabled={saving}>
            {saving ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Save className="mr-2 size-4" />
            )}
            Save pricing
          </Button>
          <Button variant="silver" onClick={() => void load()}>
            <RefreshCw className="mr-2 size-4" />
            Reload
          </Button>
        </div>
      </Section>

      {/* Orders */}
      <Section title="Orders and transactions" className="pt-0">
        <div className="panel p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Receipt className="size-4 text-neon" /> Purchase history
          </h3>
          {state.purchases.length === 0 ? (
            <p className="text-sm text-muted-foreground">No orders yet.</p>
          ) : (
            <div className="space-y-2">
              {state.purchases.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm"
                >
                  <span className="truncate">
                    {p.email || p.uid} · {p.planName} · {p.credits.toLocaleString()} credits ·{" "}
                    {formatPrice(p.amount, p.currency)}{" "}
                    <span className="text-xs text-muted-foreground">#{p.receiptNo}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{p.status}</span>
                    {p.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          variant="hero"
                          onClick={() => void managePurchase(p.id, "complete")}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void managePurchase(p.id, "fail")}
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {p.status === "completed" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void managePurchase(p.id, "refund")}
                      >
                        Refund
                      </Button>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel mt-4 p-4">
          <h3 className="mb-3 text-sm font-semibold">Credit usage by feature</h3>
          {state.spendByFeature.length === 0 ? (
            <p className="text-sm text-muted-foreground">No credit spending yet.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {state.spendByFeature.map((row) => (
                <div
                  key={row.feature}
                  className="flex justify-between rounded-lg border border-border/60 px-3 py-2 text-sm"
                >
                  <span className="truncate">{row.feature}</span>
                  <span className="font-semibold text-neon">{row.credits.toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>
      <AiUsageMetering />
      <CreditSimulator />
      <ReconciliationPanel />
    </>
  );

  function updatePromo(index: number, patch: Partial<Promotion>) {
    if (!pricing) return;
    const promotions = [...pricing.promotions];
    promotions[index] = { ...promotions[index], ...patch };
    setPricing({ ...pricing, promotions });
  }
}

function QualityRateRow({
  icon,
  title,
  rates,
  defaults,
  onChange,
}: {
  icon: React.ReactNode;
  title: string;
  rates: Record<QualityLevel, number>;
  defaults: Record<QualityLevel, number>;
  onChange: (rates: Record<QualityLevel, number>) => void;
}) {
  return (
    <div>
      <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        {icon} {title}
      </h4>
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
        {QUALITY_LEVELS.map((level) => (
          <label key={level} className="text-[11px] text-muted-foreground">
            {QUALITY_LABEL[level]}
            <Input
              value={String(rates?.[level] ?? "")}
              inputMode="decimal"
              placeholder={String(defaults[level])}
              aria-label={`${title} ${QUALITY_LABEL[level]}`}
              className="mt-1 h-8"
              onChange={(e) => {
                const raw = e.target.value;
                const num = Number(raw);
                const value =
                  raw.trim() === "" || !Number.isFinite(num) || num <= 0
                    ? defaults[level]
                    : Math.min(1000, num);
                onChange({ ...rates, [level]: value });
              }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-xs text-muted-foreground">
      {label}
      <Input
        value={String(value)}
        inputMode="decimal"
        className="mt-1 h-8"
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      />
    </label>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-bold">{value}</p>
    </div>
  );
}

/**
 * AI usage & metering — the audit view behind each credit charge and balance movement.
 */
export function AiUsageMetering() {
  const [data, setData] = useState<Awaited<ReturnType<typeof adminAiUsageLog>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState<"today" | "7d" | "all">("today");

  const load = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setBusy(true);
    try {
      const idToken = await current.getIdToken();
      const now = new Date();
      const since = period === "today"
        ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
        : period === "7d"
          ? new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString()
          : undefined;
      setData(await adminAiUsageLog({ data: { idToken, limit: 500, ...(since ? { since } : {}) } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load AI usage.");
    } finally {
      setBusy(false);
    }
  }, [period]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredRows = (data?.rows ?? []).filter((row) => {
    if (period === "all") return true;
    const created = new Date(row.createdAt).getTime();
    if (!Number.isFinite(created)) return false;
    const age = Date.now() - created;
    return period === "today"
      ? new Date(row.createdAt).toDateString() === new Date().toDateString()
      : age >= 0 && age <= 7 * 24 * 60 * 60 * 1000;
  });

  return (
    <Section
      eyebrow="Metering"
      title="AI usage & credits"
      description="Provider-reported token usage, credit settlement, and events where provider metering is not available."
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="text-xs font-medium text-muted-foreground">Period
          <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} className="ml-2 h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground">
            <option value="today">Today</option><option value="7d">Last 7 days</option><option value="all">Latest records</option>
          </select>
        </label>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={busy}>
          {busy ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          Refresh
        </Button>
      </div>
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Stat label="Requests (loaded)" value={filteredRows.length.toLocaleString()} />
            <Stat label="Free requests (loaded)" value={filteredRows.filter((row) => row.freeRequest).length.toLocaleString()} />
            <Stat label="Credits charged (reported)" value={filteredRows.filter((row) => row.creditSettlementReported).reduce((sum, row) => sum + row.creditsCharged, 0).toFixed(4)} />
            <Stat label="Input tokens (loaded)" value={filteredRows.reduce((sum, row) => sum + row.inputTokens, 0).toLocaleString()} />
            <Stat label="Output tokens (loaded)" value={filteredRows.reduce((sum, row) => sum + row.outputTokens, 0).toLocaleString()} />
            <Stat label="Reasoning tokens (included in output)" value={filteredRows.reduce((sum, row) => sum + (row.reasoningTokens || 0), 0).toLocaleString()} />
            <Stat label="Reported provider cost (USD)" value={filteredRows.filter((row) => row.costReported).reduce((sum, row) => sum + row.estimatedApiCostUsd, 0).toFixed(4)} />
            <Stat label="Usage not reported" value={filteredRows.filter((row) => !row.usageReported).length.toLocaleString()} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Figures are calculated from the latest {data.rows.length} provider-usage records returned by the server, not a complete historical aggregate.</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[1120px] text-left text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="px-2 py-2">When</th>
                  <th className="px-2 py-2">User / email</th>
                  <th className="px-2 py-2">Platform</th>
                  <th className="px-2 py-2">Feature / model</th>
                  <th className="px-2 py-2">Provider cost</th>
                  <th className="px-2 py-2">In / Total out / Reasoning / Other out / Cached</th>
                  <th className="px-2 py-2">Credits charged</th>
                  <th className="px-2 py-2">Balance before → after</th>
                  <th className="px-2 py-2">Type</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr key={row.id} className="border-t border-border/50">
                    <td className="px-2 py-2 whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td className="px-2 py-2"><div className="font-semibold">{row.username ? `@${row.username}` : row.userName || row.userId || row.uid.slice(0, 10) + "…"}</div><div className="text-muted-foreground">{row.userName}{row.userName && row.userEmail ? " · " : ""}{row.userEmail || row.uid}</div></td>
                    <td className="px-2 py-2 uppercase">{row.platform}</td>
                    <td className="px-2 py-2"><div>{row.feature}</div><div className="text-muted-foreground">{row.model}</div></td>
                    <td className="px-2 py-2">{row.costReported ? `${row.estimatedApiCostUsd.toFixed(6)}` : "Not reported"}</td>
                    <td className="px-2 py-2">
                      {row.usageReported ? `${row.inputTokens.toLocaleString()} / ${row.outputTokens.toLocaleString()} / ${row.cachedInputTokens.toLocaleString()}` : "Token usage not reported"}
                    </td>
                    <td className="px-2 py-2 font-semibold text-neon">
                      {row.creditSettlementReported ? row.creditsCharged.toFixed(4) : "Not captured"}
                    </td>
                    <td className="px-2 py-2">
                      {row.balanceReported ? `${row.creditsBefore.toFixed(2)} → ${row.creditsAfter.toFixed(2)}` : "Not captured"}
                    </td>
                    <td className="px-2 py-2">
                      {row.adminBypass
                        ? "Admin (free)"
                        : row.freeRequest
                          ? "Free daily"
                          : row.status === "failed"
                            ? "Failed (refunded)"
                            : "Paid"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {busy ? "Loading usage…" : "No metered AI requests yet."}
        </p>
      )}
    </Section>
  );
}

/** Credit simulator — uses the active model-specific BQ token rule. */
function CreditSimulator() {
  const [inputTokens, setInputTokens] = useState("4000");
  const [outputTokens, setOutputTokens] = useState("2000");
  const [cachedTokens, setCachedTokens] = useState("0");
  const [tier, setTier] = useState<"normal" | "complex" | "extreme">("normal");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof adminSimulateCredits>> | null>(null);

  const run = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setBusy(true);
    try {
      const idToken = await current.getIdToken();
      setResult(await adminSimulateCredits({
        data: {
          idToken,
          inputTokens: Math.max(0, Math.round(Number(inputTokens) || 0)),
          outputTokens: Math.max(0, Math.round(Number(outputTokens) || 0)),
          cachedInputTokens: Math.max(0, Math.round(Number(cachedTokens) || 0)),
          tier,
        },
      }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Simulation failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section eyebrow="Modelling" title="Credit simulator" description="Estimate a request from the active BQ per-token credit rule. Nothing is saved by a simulation.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-xs text-muted-foreground">Input tokens
          <Input value={inputTokens} inputMode="numeric" className="mt-1 h-9" onChange={(e) => setInputTokens(e.target.value)} />
        </label>
        <label className="block text-xs text-muted-foreground">Output tokens
          <Input value={outputTokens} inputMode="numeric" className="mt-1 h-9" onChange={(e) => setOutputTokens(e.target.value)} />
        </label>
        <label className="block text-xs text-muted-foreground">Cached tokens
          <Input value={cachedTokens} inputMode="numeric" className="mt-1 h-9" onChange={(e) => setCachedTokens(e.target.value)} />
        </label>
        <label className="block text-xs text-muted-foreground">Model tier
          <select value={tier} onChange={(e) => setTier(e.target.value as typeof tier)} className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
            <option value="normal">BQ-7-Star</option>
            <option value="complex">BQ-7-Star advanced</option>
            <option value="extreme">BQ-7-Star maximum</option>
          </select>
        </label>
      </div>
      <Button size="sm" className="mt-4" onClick={() => void run()} disabled={busy}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Coins className="mr-2 h-4 w-4" />}
        Simulate charge
      </Button>
      {result ? <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Stat label="Estimated BQ credits" value={result.credits.toFixed(12)} />
        <Stat label="Active rule" value={result.ruleId} />
      </div> : null}
    </Section>
  );
}

/**
 * Background reconciliation feed — reserve-vs-actual mismatches and provider
 * accounting gaps, with the request id and the recommended action.
 */
function ReconciliationPanel() {
  const [data, setData] = useState<Awaited<ReturnType<typeof adminReconciliation>> | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (runPass = false) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setBusy(true);
    try {
      const idToken = await current.getIdToken();
      const next = await adminReconciliation({ data: { idToken, run: runPass } });
      setData(next);
      if (runPass) {
        toast.success(
          next.lastRun
            ? `Reconciled ${next.lastRun.scanned} requests · ${next.lastRun.released} reserve(s) released.`
            : "Reconciliation complete.",
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load reconciliation.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  return (
    <Section
      eyebrow="Accounting"
      title="Credit reconciliation"
      description="Automatic checks for reserved-but-never-settled requests, reserve-vs-actual drift and missing usage records. Issues that need you also arrive by in-app alert and email."
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => void load(true)} disabled={busy}>
          {busy ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          Run reconciliation now
        </Button>
        {data ? (
          <span className="text-xs text-muted-foreground">
            {data.open} issue(s) needing action · {data.findings.length} recorded
          </span>
        ) : null}
      </div>
      {data && data.findings.length > 0 ? (
        <div className="space-y-3">
          {data.findings.map((finding) => (
            <div key={finding.id} className="panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold capitalize">
                  {finding.kind.replace(/_/g, " ")}
                  <span
                    className={`ml-2 rounded-full px-2 py-0.5 text-[10px] ${
                      finding.autoResolved
                        ? "bg-emerald-500/15 text-emerald-400"
                        : "bg-amber-500/15 text-amber-400"
                    }`}
                  >
                    {finding.autoResolved ? "Auto-resolved" : "Needs action"}
                  </span>
                </p>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {finding.requestId || finding.reservationId}
                </span>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{finding.detail}</p>
              <p className="mt-1 text-xs">
                <span className="text-muted-foreground">Recommended: </span>
                {finding.recommendation}
              </p>
              <p className="mt-2 text-[11px] text-muted-foreground">
                reserved {finding.reserved.toFixed(4)} · charged {finding.settled.toFixed(4)} ·
                metered {finding.metered.toFixed(4)} · user{" "}
                <span className="font-mono">{finding.uid.slice(0, 10)}…</span> ·{" "}
                {finding.createdAt ? new Date(finding.createdAt).toLocaleString() : ""}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {busy ? "Checking…" : "No accounting issues found. Credits and usage records agree."}
        </p>
      )}
    </Section>
  );
}
