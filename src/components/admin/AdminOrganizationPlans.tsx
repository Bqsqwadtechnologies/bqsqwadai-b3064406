/**
 * Administrator: Organization AI plan builder.
 *
 * Every organization plan — its price, billing period, limits, allowances,
 * capabilities, trial and ordering — is created here at runtime and stored in
 * the database. The application has no default organization plan and no fallback
 * price: whatever is saved here is what the product offers.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminDeleteOrganizationPlan,
  adminListOrganizationPlans,
  adminSaveOrganizationPlan,
} from "@/lib/organization.functions";
import { adminSetPlanDeactivated } from "@/lib/live-studio.functions";
import { ORG_FEATURES, ORG_FEATURE_LABEL, type OrgFeature, type OrgPlan } from "@/lib/organization-schema";

const BLANK: OrgPlan = {
  id: "",
  name: "",
  description: "",
  status: "draft",
  billingPeriod: "monthly",
  priceUsd: 0,
  memberLimit: 0,
  workspaceLimit: 0,
  storageMb: 0,
  creditAllowance: 0,
  inputTokenAllowance: 0,
  outputTokenAllowance: 0,
  features: [],
  models: [],
  supportLevel: "",
  trialDays: 0,
  autoRenew: true,
  recommended: false,
  isDefault: false,
  sortOrder: 0,
  updatedAt: "",
};

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

export function AdminOrganizationPlans() {
  const [plans, setPlans] = useState<OrgPlan[]>([]);
  const [draft, setDraft] = useState<OrgPlan>(BLANK);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await adminListOrganizationPlans({ data: { idToken: await idToken() } });
      setPlans(result.plans);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load organization plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (draft.name.trim().length < 2) {
      toast.error("Give the plan a name first.");
      return;
    }
    setBusy(true);
    try {
      await adminSaveOrganizationPlan({
        data: {
          idToken: await idToken(),
          plan: {
            id: draft.id,
            name: draft.name,
            description: draft.description,
            status: draft.status,
            billingPeriod: draft.billingPeriod,
            priceUsd: Number(draft.priceUsd),
            memberLimit: Math.trunc(Number(draft.memberLimit)),
            workspaceLimit: Math.trunc(Number(draft.workspaceLimit)),
            storageMb: Math.trunc(Number(draft.storageMb)),
            creditAllowance: Number(draft.creditAllowance),
            inputTokenAllowance: Number(draft.inputTokenAllowance),
            outputTokenAllowance: Number(draft.outputTokenAllowance),
            features: draft.features,
            models: draft.models,
            supportLevel: draft.supportLevel,
            trialDays: Math.trunc(Number(draft.trialDays)),
            autoRenew: draft.autoRenew,
            recommended: draft.recommended,
            isDefault: draft.isDefault,
            sortOrder: Math.trunc(Number(draft.sortOrder)),
          },
        },
      });
      toast.success("Plan saved.");
      setDraft(BLANK);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That plan could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(plan: OrgPlan, on: boolean) {
    const notice = on ? "" : (window.prompt("Message shown to organizations on this plan (optional):", plan.deactivationNotice ?? "This plan has been paused by the administrator. Your data is safe.") ?? "");
    setBusy(true);
    try {
      await adminSetPlanDeactivated({ data: { idToken: await idToken(), planId: plan.id, deactivated: !on, notice } });
      toast.success(on ? "Plan reactivated" : "Plan deactivated — new sign-ups blocked, data kept");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not change the plan.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(planId: string) {
    setBusy(true);
    try {
      await adminDeleteOrganizationPlan({ data: { idToken: await idToken(), planId } });
      toast.success("Plan deleted.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That plan could not be deleted.");
    } finally {
      setBusy(false);
    }
  }

  const toggleFeature = (feature: OrgFeature) =>
    setDraft((prev) => ({
      ...prev,
      features: prev.features.includes(feature)
        ? prev.features.filter((f) => f !== feature)
        : [...prev.features, feature],
    }));

  const numberField = (
    label: string,
    key: keyof OrgPlan,
    hint?: string,
  ) => (
    <label className="block text-xs">
      <span className="text-muted-foreground">{label}</span>
      <Input
        type="number"
        min={0}
        value={String(draft[key] ?? 0)}
        onChange={(event) => setDraft((prev) => ({ ...prev, [key]: Number(event.target.value) }))}
        className="mt-1"
      />
      {hint ? <span className="mt-1 block text-[10px] text-muted-foreground">{hint}</span> : null}
    </label>
  );

  return (
    <Section
      eyebrow="Organization AI"
      title="Organization plans"
      description="Create and price the Organization AI plans the product offers. Nothing is hardcoded — these records are the only source of organization pricing, limits and capabilities."
    >
      <div className="space-y-5">
        <div className="panel space-y-4 p-5">
          <h3 className="font-semibold">{draft.id ? "Edit plan" : "New plan"}</h3>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Plan name"
            />
            <Input
              value={draft.supportLevel}
              onChange={(e) => setDraft((prev) => ({ ...prev, supportLevel: e.target.value }))}
              placeholder="Support level (e.g. Priority email)"
            />
          </div>

          <Textarea
            value={draft.description}
            onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
            placeholder="What this plan is for"
            rows={2}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="text-muted-foreground">Status</span>
              <select
                value={draft.status}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, status: e.target.value as OrgPlan["status"] }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-sm"
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="retired">Retired</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">Billing period</span>
              <select
                value={draft.billingPeriod}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    billingPeriod: e.target.value as OrgPlan["billingPeriod"],
                  }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-sm"
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
            </label>
            {numberField("Reference price (USD)", "priceUsd")}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {numberField("Member limit", "memberLimit", "0 = unlimited")}
            {numberField("Workspace limit", "workspaceLimit", "0 = unlimited")}
            {numberField("Storage (MB)", "storageMb")}
            {numberField("Credit allowance", "creditAllowance")}
            {numberField("Input token allowance", "inputTokenAllowance")}
            {numberField("Output token allowance", "outputTokenAllowance")}
            {numberField("Trial days", "trialDays")}
            {numberField("Sort order", "sortOrder")}
          </div>

          <div>
            <p className="text-xs text-muted-foreground">Capabilities included</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ORG_FEATURES.map((feature) => (
                <Button
                  key={feature}
                  size="sm"
                  variant={draft.features.includes(feature) ? "hero" : "silver"}
                  onClick={() => toggleFeature(feature)}
                >
                  {ORG_FEATURE_LABEL[feature]}
                </Button>
              ))}
            </div>
          </div>

          <Input
            value={draft.models.join(", ")}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                models: e.target.value
                  .split(",")
                  .map((m) => m.trim())
                  .filter(Boolean),
              }))
            }
            placeholder="Model access, comma separated (leave empty for every available model)"
          />

          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={draft.autoRenew}
                onCheckedChange={(value) => setDraft((prev) => ({ ...prev, autoRenew: value }))}
              />
              Auto renew
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={draft.recommended}
                onCheckedChange={(value) => setDraft((prev) => ({ ...prev, recommended: value }))}
              />
              Show as recommended
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={draft.isDefault}
                onCheckedChange={(value) => setDraft((prev) => ({ ...prev, isDefault: value }))}
              />
              Default plan for new organizations
            </label>
          </div>

          <div className="flex gap-2">
            <Button onClick={() => void save()} disabled={busy} className="gap-2">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {draft.id ? "Save changes" : "Create plan"}
            </Button>
            {draft.id ? (
              <Button variant="silver" onClick={() => setDraft(BLANK)}>
                Cancel
              </Button>
            ) : null}
          </div>
        </div>

        <div className="panel p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <Plus className="size-4" /> Existing plans
          </h3>
          {loading ? (
            <div className="mt-4 h-24 animate-pulse rounded-xl bg-card/40" />
          ) : plans.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No organization plan exists yet, so Organization AI capabilities stay locked until one
              is created and assigned.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border/50 text-sm">
              {plans.map((plan) => (
                <li key={plan.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex-1">
                    {plan.name}
                    <span className="block text-xs text-muted-foreground">
                      ${plan.priceUsd} / {plan.billingPeriod} · {plan.features.length} capabilities ·
                      members {plan.memberLimit || "unlimited"}
                    </span>
                  </span>
                  <Badge variant={plan.status === "active" ? "default" : "secondary"}>{plan.status}</Badge>
                  <label className="flex items-center gap-2 text-xs">
                    <Switch
                      checked={!plan.deactivated}
                      disabled={busy}
                      onCheckedChange={(on) => void toggleActive(plan, on)}
                      aria-label={`${plan.name} ${plan.deactivated ? "deactivated" : "active"}`}
                    />
                    {plan.deactivated ? "Deactivated" : "Active"}
                  </label>
                  <Button size="sm" variant="silver" onClick={() => setDraft(plan)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="silver" disabled={busy} onClick={() => void remove(plan.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Section>
  );
}
