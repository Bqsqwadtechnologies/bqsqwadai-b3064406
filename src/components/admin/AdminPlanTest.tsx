/** Admin: Plan Test Mode — switch any account to any plan for free, or deactivate it, in every section. */
import { useCallback, useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { FlaskConical, Power, Search, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminDeactivateUserPlan, adminFindAccounts, adminPlanTestState, adminSetPlanTestMode, adminSwitchPlan,
} from "@/lib/admin-plan-switch.functions";

async function tok() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}
const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Failed");
type State = Awaited<ReturnType<typeof adminPlanTestState>>;
type Sec = State["sections"][number];

export function AdminPlanTest() {
  const [state, setState] = useState<State | null>(null);
  const [target, setTarget] = useState<string | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Array<{ uid: string; email: string; name: string }>>([]);

  const load = useCallback(async (uid?: string) => {
    try { setState(await adminPlanTestState({ data: { idToken: await tok(), ...(uid ? { targetUid: uid } : {}) } })); } catch (e) { fail(e); }
  }, []);
  useEffect(() => { void load(target); }, [load, target]);
  if (!state) return <Spinner className="size-5 animate-pulse" />;
  const isSelf = state.target.uid === state.self;

  return (
    <Section title="Plan Test Mode" description="Switch any account to any plan for free, or turn a plan off, in every section. Only administrators can do this, and every change goes into the admin log.">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-5">
          <FlaskConical className="size-6 text-primary" />
          <div className="min-w-[14rem] flex-1">
            <p className="font-semibold">Plan Test Mode {state.testMode ? "is on" : "is off"}</p>
            <p className="text-sm text-muted-foreground">{state.testMode ? "Your account now behaves exactly like the plans set below, with no admin unlock. You can switch plans for free." : "Turn on to switch plans for free and see the site exactly as each plan's customers do."}</p>
          </div>
          <Switch checked={state.testMode} onCheckedChange={async (on) => { try { await adminSetPlanTestMode({ data: { idToken: await tok(), on } }); toast.success(on ? "Plan Test Mode on" : "Plan Test Mode off — full admin access restored"); await load(target); } catch (e) { fail(e); } }} />
        </div>

        <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center gap-2">
            <UserRound className="size-5 text-muted-foreground" />
            <span className="flex-1 font-medium">{isSelf ? "Your account" : state.target.name || state.target.email}<span className="ml-2 text-sm text-muted-foreground">{state.target.email}</span></span>
            {!isSelf && <Button size="sm" variant="outline" onClick={() => { setTarget(undefined); setResults([]); }}>Back to my account</Button>}
          </div>
          <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); try { setResults(await adminFindAccounts({ data: { idToken: await tok(), query } })); } catch (err) { fail(err); } }}>
            <Input placeholder="Find a user by email or ID" value={query} onChange={(e) => setQuery(e.target.value)} />
            <Button type="submit" variant="outline" disabled={query.trim().length < 2}><Search className="mr-1 size-4" />Find</Button>
          </form>
          {results.map((r) => (
            <button key={r.uid} type="button" onClick={() => { setTarget(r.uid); setResults([]); }} className="block w-full rounded-lg border border-border p-2 text-left text-sm hover:bg-muted">
              <b>{r.name || r.email}</b> <span className="text-muted-foreground">{r.email}</span>
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {state.sections.map((s) => <SectionCard key={s.section} s={s} targetUid={state.target.uid} enabled={state.testMode} reload={() => load(target)} />)}
        </div>
      </div>
    </Section>
  );
}

function SectionCard({ s, targetUid, enabled, reload }: { s: Sec; targetUid: string; enabled: boolean; reload: () => Promise<void> }) {
  const [days, setDays] = useState(30);
  const [orgId, setOrgId] = useState(s.orgs?.[0]?.id ?? "");
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const active = ["active", "trialing"].includes(s.current.status);
  const currentPlanId = active ? s.current.planId : null;
  const noOrg = s.section === "organization" && !s.orgs?.length;

  const handleTogglePlan = async (p: Sec["plans"][number], turnOn: boolean) => {
    setBusyPlanId(p.id);
    try {
      if (turnOn) {
        if (!enabled) {
          await adminSetPlanTestMode({ data: { idToken: await tok(), on: true } });
        }
        await adminSwitchPlan({
          data: {
            idToken: await tok(),
            targetUid,
            section: s.section,
            planId: p.id,
            days,
            ...(orgId ? { orgId } : {}),
          },
        });
        toast.success(`${p.name} activated for testing (synced across website & app)`);
      } else {
        await adminDeactivateUserPlan({
          data: {
            idToken: await tok(),
            targetUid,
            section: s.section,
            ...(orgId ? { orgId } : {}),
          },
        });
        toast.success(`${p.name} deactivated`);
      }
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusyPlanId(null);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">{s.label}</h3>
          <p className="text-xs text-muted-foreground">
            Current: <b className="text-foreground">{s.current.planName ?? "None"}</b>
            {s.current.expiresAt && active ? ` · until ${new Date(s.current.expiresAt).toLocaleDateString()}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-xs text-muted-foreground">
            <Input
              className="h-7 w-16 text-xs"
              type="number"
              min={1}
              max={3650}
              value={days}
              onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
            />
            days
          </label>
          <Badge variant={active ? "default" : "secondary"}>
            {active ? "active" : s.current.status}
          </Badge>
        </div>
      </div>

      {s.section === "organization" && (s.orgs?.length ?? 0) > 1 && (
        <select
          className="w-full rounded-lg border border-border bg-background p-2 text-sm"
          value={orgId}
          onChange={(e) => setOrgId(e.target.value)}
        >
          {s.orgs!.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}

      {noOrg ? (
        <p className="text-sm text-muted-foreground">
          This account doesn't own an organization yet. Create one on the Organization page first.
        </p>
      ) : s.plans.length === 0 ? (
        <p className="text-sm text-muted-foreground">No plans have been created for this section yet.</p>
      ) : (
        <div className="space-y-2">
          {s.plans.map((p) => {
            const isThisPlanActive = active && currentPlanId === p.id;
            const isBusy = busyPlanId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                  isThisPlanActive
                    ? "border-primary/50 bg-primary/5"
                    : "border-border/60 bg-background/50 hover:bg-muted/40"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{p.name}</span>
                    {isThisPlanActive && (
                      <Badge variant="default" className="h-5 text-[10px]">
                        Active
                      </Badge>
                    )}
                  </div>
                  {p.detail && (
                    <p className="truncate text-xs text-muted-foreground">{p.detail}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {isBusy && <Spinner className="size-4 animate-pulse text-muted-foreground" />}
                  <Switch
                    checked={isThisPlanActive}
                    disabled={isBusy}
                    onCheckedChange={(checked) => handleTogglePlan(p, checked)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
