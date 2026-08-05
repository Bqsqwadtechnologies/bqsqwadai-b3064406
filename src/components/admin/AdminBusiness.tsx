import { useCallback, useEffect, useState } from "react";
import { Briefcase, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminBusinessAction,
  adminSetLeadStatus,
  getBusinessAdminState,
  saveBusinessPricingConfig,
} from "@/lib/business.functions";
import { usd, type BusinessTier } from "@/lib/business-catalog";

type State = Awaited<ReturnType<typeof getBusinessAdminState>>;

export function AdminBusiness() {
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tiers, setTiers] = useState<BusinessTier[]>([]);

  const idToken = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("Please log in again.");
    return current.getIdToken();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getBusinessAdminState({ data: { idToken: await idToken() } });
      setState(result);
      setTiers(result.pricing.tiers);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load Business data.");
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const patchTier = (id: string, patch: Partial<BusinessTier>) =>
    setTiers((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const savePricing = async () => {
    if (!state) return;
    setBusy(true);
    try {
      const result = await saveBusinessPricingConfig({
        data: { idToken: await idToken(), config: { ...state.pricing, tiers } },
      });
      setState({ ...state, pricing: result.pricing });
      setTiers(result.pricing.tiers);
      toast.success("Business pricing saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save pricing.");
    } finally {
      setBusy(false);
    }
  };

  const act = async (
    uid: string,
    action: "suspend" | "reactivate" | "cancel" | "grant" | "extend",
  ) => {
    setBusy(true);
    try {
      const result = await adminBusinessAction({ data: { idToken: await idToken(), uid, action } });
      setState((prev) => (prev ? { ...prev, subscriptions: result.subscriptions } : prev));
      toast.success("Subscription updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  const setLead = async (id: string, status: "new" | "contacted" | "won" | "lost") => {
    try {
      const result = await adminSetLeadStatus({ data: { idToken: await idToken(), id, status } });
      setState((prev) => (prev ? { ...prev, leads: result.leads } : prev));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update that lead.");
    }
  };

  const stats = state?.stats;

  return (
    <Section
      title="Business Plan control centre"
      description="Subscriptions, revenue, pricing and enterprise leads."
    >
      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl border border-border/50 bg-card/40" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Active subscriptions", value: String(stats?.active ?? 0) },
              { label: "On free trial", value: String(stats?.trialing ?? 0) },
              { label: "MRR", value: usd(stats?.mrr ?? 0) },
              { label: "ARR", value: usd(stats?.arr ?? 0) },
              { label: "Revenue this month", value: usd(stats?.revenueThisMonth ?? 0) },
              { label: "Revenue all-time", value: usd(stats?.revenueTotal ?? 0) },
              { label: "Blocked access attempts", value: String(stats?.deniedAttempts ?? 0) },
              { label: "Open enterprise leads", value: String(stats?.openLeads ?? 0) },
            ].map((card) => (
              <div key={card.label} className="panel p-4">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-1 text-xl font-semibold">{card.value}</p>
              </div>
            ))}
          </div>

          <h3 className="mt-10 mb-3 flex items-center gap-2 text-lg font-semibold">
            <Briefcase className="size-4 text-neon" /> Tier pricing
          </h3>
          <div className="panel overflow-x-auto p-0">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-border/60 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3">Monthly</th>
                  <th className="px-4 py-3">Yearly</th>
                  <th className="px-4 py-3">Assistants</th>
                  <th className="px-4 py-3">Seats</th>
                  <th className="px-4 py-3">Visible</th>
                </tr>
              </thead>
              <tbody>
                {tiers.map((tier) => (
                  <tr key={tier.id} className="border-b border-border/40 last:border-0">
                    <td className="px-4 py-3 font-medium">{tier.name}</td>
                    <td className="px-4 py-2">
                      <Input
                        type="number"
                        step="0.01"
                        className="h-9 w-28"
                        value={tier.monthly}
                        onChange={(event) =>
                          patchTier(tier.id, { monthly: Number(event.target.value) })
                        }
                      />
                    </td>
                    <td className="px-4 py-2">
                      <Input
                        type="number"
                        step="0.01"
                        className="h-9 w-28"
                        value={tier.yearly}
                        onChange={(event) =>
                          patchTier(tier.id, { yearly: Number(event.target.value) })
                        }
                      />
                    </td>
                    <td className="px-4 py-2">
                      <Input
                        type="number"
                        className="h-9 w-24"
                        value={tier.limits.assistants}
                        onChange={(event) =>
                          patchTier(tier.id, {
                            limits: { ...tier.limits, assistants: Number(event.target.value) },
                          })
                        }
                      />
                    </td>
                    <td className="px-4 py-2">
                      <Input
                        type="number"
                        className="h-9 w-24"
                        value={tier.limits.teamMembers}
                        onChange={(event) =>
                          patchTier(tier.id, {
                            limits: { ...tier.limits, teamMembers: Number(event.target.value) },
                          })
                        }
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => patchTier(tier.id, { enabled: !tier.enabled })}
                      >
                        {tier.enabled ? "Enabled" : "Hidden"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button
            className="mt-3"
            size="sm"
            variant="hero"
            disabled={busy}
            onClick={() => void savePricing()}
          >
            {busy ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Save className="mr-2 size-4" />
            )}
            Save pricing
          </Button>

          <h3 className="mt-10 mb-3 text-lg font-semibold">Business subscriptions</h3>
          <div className="panel overflow-x-auto p-0">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-border/60 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expires</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(state?.subscriptions ?? []).map((sub) => (
                  <tr key={sub.uid} className="border-b border-border/40 last:border-0">
                    <td className="px-4 py-3">
                      <p className="font-medium">{sub.companyName || sub.email || sub.uid}</p>
                      <p className="text-xs text-muted-foreground">{sub.uid}</p>
                    </td>
                    <td className="px-4 py-3">
                      {sub.tierName}
                      <span className="block text-xs text-muted-foreground">{sub.cycle}</span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <Badge variant={sub.suspended ? "destructive" : "secondary"}>
                        {sub.suspended ? "suspended" : sub.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {sub.expiresAt ? new Date(sub.expiresAt).toLocaleDateString() : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() =>
                            void act(sub.uid, sub.suspended ? "reactivate" : "suspend")
                          }
                        >
                          {sub.suspended ? "Reactivate" : "Suspend"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void act(sub.uid, "extend")}
                        >
                          Extend
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void act(sub.uid, "cancel")}
                        >
                          Cancel
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(state?.subscriptions ?? []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                      No Business subscriptions yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <h3 className="mt-10 mb-3 text-lg font-semibold">Enterprise leads</h3>
          <div className="panel p-0">
            {(state?.leads ?? []).length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">No leads yet.</p>
            ) : (
              <ul className="divide-y divide-border/40 text-sm">
                {state!.leads.map((lead) => (
                  <li key={lead.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {lead.company} · {lead.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {lead.email}
                          {lead.phone ? ` · ${lead.phone}` : ""}
                          {lead.teamSize ? ` · ${lead.teamSize}` : ""}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        {(["contacted", "won", "lost"] as const).map((status) => (
                          <Button
                            key={status}
                            size="sm"
                            variant={lead.status === status ? "hero" : "ghost"}
                            onClick={() => void setLead(lead.id, status)}
                          >
                            {status}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">{lead.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <h3 className="mt-10 mb-3 text-lg font-semibold">Access audit trail</h3>
          <div className="panel p-0">
            <ul className="divide-y divide-border/40 text-sm">
              {(state?.audit ?? []).slice(0, 40).map((entry) => (
                <li key={entry.id} className="px-4 py-2.5 text-xs">
                  <span
                    className={
                      entry.kind.startsWith("denied") ? "text-destructive" : "text-muted-foreground"
                    }
                  >
                    {entry.kind}
                  </span>{" "}
                  · {entry.email || entry.uid} · {entry.route} · {entry.createdAt}
                </li>
              ))}
              {(state?.audit ?? []).length === 0 && (
                <li className="px-4 py-8 text-center text-muted-foreground">No activity yet.</li>
              )}
            </ul>
          </div>
        </>
      )}
    </Section>
  );
}
