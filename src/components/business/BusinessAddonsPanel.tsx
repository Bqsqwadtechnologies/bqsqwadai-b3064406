/**
 * Advanced add-on marketplace for a Business subscriber.
 *
 * Every row reflects the server's entitlement state for that feature: bundled
 * with the tier, already purchased, buyable as an add-on, or not sold on this
 * plan. Purchases go through Paystack and only unlock after the payment is
 * verified server-side.
 */
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Lock, ShoppingCart, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { cancelAddonFn, getBusinessAddons, startAddonCheckout } from "@/lib/business.functions";
import { usd } from "@/lib/business-catalog";

type State = Awaited<ReturnType<typeof getBusinessAddons>>;

export function BusinessAddonsPanel({ onChanged }: { onChanged?: () => void }) {
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [units, setUnits] = useState<Record<string, number>>({});

  const idToken = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("Please sign in again.");
    return current.getIdToken();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setState(await getBusinessAddons({ data: { idToken: await idToken() } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load add-ons.");
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const buy = async (addonId: string, perUnit: boolean) => {
    setBusy(addonId);
    try {
      const result = await startAddonCheckout({
        data: {
          idToken: await idToken(),
          addonId,
          ...(perUnit ? { quantity: Math.max(1, Math.min(20, units[addonId] ?? 1)) } : {}),
          cycle: "monthly" as const,
          origin: window.location.origin,
        },
      });
      window.location.href = result.checkoutUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start checkout.");
      setBusy(null);
    }
  };

  const drop = async (addonId: string) => {
    setBusy(addonId);
    try {
      await cancelAddonFn({ data: { idToken: await idToken(), addonId } });
      toast.success("Add-on ended. The feature is now locked.");
      await load();
      onChanged?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not cancel that add-on.");
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading add-ons…
      </div>
    );
  }
  if (!state) return null;
  const planActive = state.access.active === true;

  return (
    <div className="space-y-5">
      {!planActive && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4"
        >
          <p className="flex items-center gap-2 text-sm">
            <Lock className="size-4 shrink-0" />
            An active Business subscription is required before adding workspace add-ons. Choose a
            Business plan first.
          </p>
          <Button asChild size="sm">
            <a href="/subscribe">Choose a Business plan</a>
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-card/50 p-4">
        <div>
          <h3 className="text-sm font-semibold">Advanced add-ons</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Bundled free on higher tiers, available per feature on lower ones. Nothing unlocks until
            a payment is verified on our servers.
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Add-ons / month</p>
          <p className="text-xl font-semibold">{usd(state.addonMonthly)}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {state.free.map((item) => (
          <Badge key={item.feature} variant="secondary" className="gap-1 text-[11px]">
            <Check className="size-3 text-neon" /> {item.label} — free on every plan
          </Badge>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {state.items.map((item) => (
          <div
            key={item.id}
            className="flex flex-col rounded-2xl border border-border/60 bg-card/50 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">{item.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">{item.blurb}</p>
              </div>
              {item.state === "included" && (
                <Badge className="shrink-0 gap-1 text-[10px]">
                  <Check className="size-3" /> Included
                </Badge>
              )}
              {item.state === "purchased" && (
                <Badge variant="secondary" className="shrink-0 gap-1 text-[10px]">
                  <Sparkles className="size-3 text-neon" /> Active
                </Badge>
              )}
              {item.state === "unavailable" && (
                <Badge variant="outline" className="shrink-0 gap-1 text-[10px]">
                  <Lock className="size-3" /> Upgrade
                </Badge>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {usd(item.price)}/mo{item.perUnit ? " per unit" : ""}
              </span>
              {item.perUnit && item.units > 0 && <span>{item.units} unit(s) available</span>}
              {item.expiresAt && (
                <span>Renews {new Date(item.expiresAt).toLocaleDateString()}</span>
              )}
            </div>

            <div className="mt-4 flex items-center gap-2">
              {item.state === "addon" && (
                <>
                  {item.perUnit && (
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      value={units[item.id] ?? 1}
                      onChange={(event) =>
                        setUnits((prev) => ({ ...prev, [item.id]: Number(event.target.value) }))
                      }
                      className="h-9 w-20"
                      aria-label="Units"
                    />
                  )}
                  <Button
                    size="sm"
                    variant="hero"
                    className="flex-1"
                    disabled={busy !== null || !planActive}
                    onClick={() => void buy(item.id, item.perUnit)}
                  >
                    {busy === item.id ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : (
                      <ShoppingCart className="mr-2 size-4" />
                    )}
                    Add for {usd(item.price)}/mo
                  </Button>
                </>
              )}
              {item.state === "purchased" && (
                <>
                  {item.perUnit && (
                    <Button
                      size="sm"
                      variant="silver"
                      disabled={busy !== null || !planActive}
                      onClick={() => void buy(item.id, true)}
                    >
                      Add another unit
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => void drop(item.id)}
                  >
                    <X className="mr-2 size-4" /> End add-on
                  </Button>
                </>
              )}
              {item.state === "included" && (
                <p className="text-xs text-muted-foreground">
                  Bundled with your plan — nothing to pay.
                </p>
              )}
              {item.state === "unavailable" && (
                <p className="text-xs text-muted-foreground">
                  Available from{" "}
                  {item.availableIn.includes("business_professional")
                    ? "Business Professional"
                    : "a higher tier"}{" "}
                  upwards.
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
