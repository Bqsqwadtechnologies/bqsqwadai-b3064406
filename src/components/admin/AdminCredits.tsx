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
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminAdjustCredits,
  adminManagePurchase,
  getCreditAdminState,
  savePricingConfig,
} from "@/lib/admin-credits.functions";
import {
  VIDEO_LENGTHS,
  VIDEO_TIERS,
  VALIDITY_OPTIONS,
  formatPrice,
  type PricingConfig,
  type CreditPackage,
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

  const load = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setLoading(true);
    try {
      const idToken = await current.getIdToken();
      const next = await getCreditAdminState({ data: { idToken } });
      setState(next);
      setPricing(next.pricing as PricingConfig);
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

  const adjust = async (action: "grant" | "remove") => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    const credits = Number(grantAmount);
    if (!grantUid.trim() || !Number.isFinite(credits) || credits < 1) {
      toast.error("Enter a user ID and a credit amount.");
      return;
    }
    try {
      const idToken = await current.getIdToken();
      await adminAdjustCredits({
        data: { idToken, uid: grantUid.trim(), action, credits: Math.round(credits) },
      });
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
                  inputMode="numeric"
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
              icon={<Sparkles className="size-4 text-neon" />}
              title="AI Video Generation (credits/sec)"
              rates={pricing.quality.videoGen}
              defaults={DEFAULT_QUALITY_PRICING.videoGen}
              onChange={(rates) => update({ quality: { ...pricing.quality, videoGen: rates } })}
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
                  label="Credits per second"
                  value={pricing.camera.creditsPerSecond}
                  onChange={(v) => update({ camera: { ...pricing.camera, creditsPerSecond: v } })}
                />
                <NumField
                  label="Max session minutes"
                  value={pricing.camera.maxSessionMinutes}
                  onChange={(v) => update({ camera: { ...pricing.camera, maxSessionMinutes: v } })}
                />
                <NumField
                  label="HD multiplier"
                  value={pricing.camera.qualityMultipliers.hd}
                  onChange={(v) =>
                    update({
                      camera: {
                        ...pricing.camera,
                        qualityMultipliers: { ...pricing.camera.qualityMultipliers, hd: v },
                      },
                    })
                  }
                />
                <NumField
                  label="Ultra multiplier"
                  value={pricing.camera.qualityMultipliers.ultra}
                  onChange={(v) =>
                    update({
                      camera: {
                        ...pricing.camera,
                        qualityMultipliers: { ...pricing.camera.qualityMultipliers, ultra: v },
                      },
                    })
                  }
                />
              </div>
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
              <h3 className="mb-3 text-sm font-semibold">Free daily limits</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <NumField
                  label="File uploads"
                  value={pricing.dailyLimits.fileUploads}
                  onChange={(v) =>
                    update({ dailyLimits: { ...pricing.dailyLimits, fileUploads: v } })
                  }
                />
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
      <Section title="Packages, subscriptions and promotions" className="pt-0">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel p-4">
            <h3 className="mb-3 text-sm font-semibold">One-time packages</h3>
            <p className="mb-3 text-xs text-muted-foreground">
              Name, credits, bonus, price, validity and order. Changes go live for every buyer as
              soon as you save.
            </p>
            <div className="space-y-3">
              {pricing.packages.map((p, index) => {
                const patchPack = (patch: Partial<CreditPackage>) => {
                  const packages = [...pricing.packages];
                  packages[index] = { ...p, ...patch };
                  update({ packages });
                };
                const move = (delta: number) => {
                  const packages = [...pricing.packages];
                  const target = index + delta;
                  if (target < 0 || target >= packages.length) return;
                  const [row] = packages.splice(index, 1);
                  if (row) packages.splice(target, 0, row);
                  update({ packages });
                };
                return (
                  <div
                    key={p.id}
                    className="grid gap-2 rounded-lg border border-border/60 p-3 sm:grid-cols-[minmax(0,1fr)_auto]"
                  >
                    <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                      <label className="text-[11px] text-muted-foreground">
                        Name
                        <Input
                          value={p.name}
                          aria-label={`${p.name} name`}
                          className="mt-1 h-8"
                          onChange={(e) => patchPack({ name: e.target.value })}
                        />
                      </label>
                      <label className="text-[11px] text-muted-foreground">
                        Credits
                        <Input
                          value={String(p.credits)}
                          inputMode="numeric"
                          aria-label={`${p.name} credits`}
                          className="mt-1 h-8"
                          onChange={(e) =>
                            patchPack({ credits: Math.max(0, Number(e.target.value) || 0) })
                          }
                        />
                      </label>
                      <label className="text-[11px] text-muted-foreground">
                        Bonus credits
                        <Input
                          value={String(p.bonus)}
                          inputMode="numeric"
                          aria-label={`${p.name} bonus`}
                          className="mt-1 h-8"
                          onChange={(e) =>
                            patchPack({ bonus: Math.max(0, Number(e.target.value) || 0) })
                          }
                        />
                      </label>
                      <label className="text-[11px] text-muted-foreground">
                        Price ({pricing.currency})
                        <Input
                          value={String(p.price)}
                          inputMode="decimal"
                          aria-label={`${p.name} price`}
                          className="mt-1 h-8"
                          onChange={(e) =>
                            patchPack({ price: Math.max(0, Number(e.target.value) || 0) })
                          }
                        />
                      </label>
                      <label className="text-[11px] text-muted-foreground sm:col-span-2">
                        Credit validity
                        <select
                          value={String(p.validityDays ?? 0)}
                          aria-label={`${p.name} validity`}
                          className="mt-1 h-8 w-full rounded-md border border-border/60 bg-background px-2 text-xs text-foreground"
                          onChange={(e) => patchPack({ validityDays: Number(e.target.value) })}
                        >
                          {VALIDITY_OPTIONS.map((v) => (
                            <option key={v.days} value={v.days}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="flex shrink-0 flex-row items-center gap-2 sm:flex-col sm:items-end">
                      <Switch
                        checked={p.enabled}
                        aria-label={`Enable ${p.name}`}
                        onCheckedChange={(enabled) => patchPack({ enabled })}
                      />
                      <Button
                        size="sm"
                        variant="silver"
                        aria-label={`Move ${p.name} up`}
                        disabled={index === 0}
                        onClick={() => move(-1)}
                      >
                        ↑
                      </Button>
                      <Button
                        size="sm"
                        variant="silver"
                        aria-label={`Move ${p.name} down`}
                        disabled={index === pricing.packages.length - 1}
                        onClick={() => move(1)}
                      >
                        ↓
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        aria-label={`Delete ${p.name}`}
                        onClick={() =>
                          update({ packages: pricing.packages.filter((_, i) => i !== index) })
                        }
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <Button
              size="sm"
              variant="silver"
              className="mt-3"
              onClick={() =>
                update({
                  packages: [
                    ...pricing.packages,
                    {
                      id: `pack-${Date.now().toString(36)}`,
                      name: "New Pack",
                      credits: 100,
                      bonus: 0,
                      price: 9.99,
                      enabled: true,
                      validityDays: 0,
                    },
                  ],
                })
              }
            >
              Add package
            </Button>
          </div>

          <div className="panel p-4">
            <h3 className="mb-3 text-sm font-semibold">Subscription plans</h3>
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {pricing.subscriptions.map((s, index) => (
                <div key={s.id} className="flex flex-wrap items-center gap-2">
                  <span className="w-36 truncate text-xs text-muted-foreground">
                    {s.credits} · {s.period}
                  </span>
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
                  <Input
                    value={String(promo.bonusCredits)}
                    aria-label="Bonus credits"
                    className="h-8 w-28"
                    onChange={(e) =>
                      updatePromo(index, { bonusCredits: Math.max(0, Number(e.target.value) || 0) })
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
                      bonusCredits: 0,
                      enabled: true,
                    },
                  ],
                })
              }
            >
              Add promotion
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              Fields are code · discount % · bonus credits.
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
