/**
 * Advanced differentiators surface for the Business AI console.
 *
 * Every panel here is wired to live server functions — assistant tuning
 * (industry module, compliance mode, A/B testing, handoff threshold), the
 * resolution transparency ledger, the human handoff queue with full context
 * transfer, unified cross-channel customer profiles with consent controls and
 * proactive outreach, usage/bill forecasting and the explainable audit trail.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BadgeCheck,
  Bell,
  FlaskConical,
  Gauge,
  Loader2,
  Radio,
  Rocket,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  COMPLIANCE_MODES,
  FEATURE_LABEL,
  INDUSTRY_MODULES,
  OUTREACH_TRIGGER_LABEL,
  RESOLUTION_HELP,
  RESOLUTION_LABEL,
  type BusinessFeature,
  type OutreachTrigger,
  type ResolutionKind,
} from "@/lib/business-catalog";
import {
  getAbStats,
  getAdvanced,
  quickDeploy,
  readHandoffContext,
  readProfile,
  runOutreach,
  setResolutionFn,
  updateConsent,
  updateHandoff,
  upsertAssistant,
} from "@/lib/business-workspace.functions";

type Advanced = Awaited<ReturnType<typeof getAdvanced>>;
type AbStats = Awaited<ReturnType<typeof getAbStats>>["stats"];
type HandoffContext = Awaited<ReturnType<typeof readHandoffContext>>;
type ProfileView = Awaited<ReturnType<typeof readProfile>>;

type AssistantLike = {
  id: string;
  name: string;
  department: string;
  persona: string;
  greeting: string;
  language: string;
  allowedDomains: string[];
  enabled: boolean;
  industry: string;
  complianceMode: string;
  abEnabled: boolean;
  abSplit: number;
  personaB: string;
  greetingB: string;
  handoffThreshold: number;
};

function Card({
  title,
  icon,
  children,
  note,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  note?: string;
}) {
  return (
    <div className="rounded-2xl border border-border/50 bg-card/40 p-5">
      <div className="mb-1 flex items-center gap-2">
        <span className="text-neon">{icon}</span>
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      {note ? (
        <p className="mb-3 text-xs text-muted-foreground">{note}</p>
      ) : (
        <div className="mb-3" />
      )}
      {children}
    </div>
  );
}

function Locked({ feature }: { feature: BusinessFeature }) {
  return (
    <p className="rounded-xl border border-dashed border-border/60 bg-background/40 p-4 text-xs text-muted-foreground">
      <span className="font-medium text-foreground">{FEATURE_LABEL[feature]}</span> is not in your
      current plan. Upgrade to switch it on.
    </p>
  );
}

const select =
  "w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm outline-none focus:border-primary";

export function BusinessAdvanced<T extends AssistantLike>({
  assistants,
  can,
  idToken,
  onAssistantsChanged,
}: {
  assistants: T[];
  can: (f: BusinessFeature) => boolean;
  idToken: () => Promise<string>;
  onAssistantsChanged: (next: T[]) => void;
}) {
  const [data, setData] = useState<Advanced | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [assistantId, setAssistantId] = useState(assistants[0]?.id ?? "");
  const [ab, setAb] = useState<AbStats | null>(null);
  const [context, setContext] = useState<HandoffContext | null>(null);
  const [profileView, setProfileView] = useState<ProfileView | null>(null);
  const [deploy, setDeploy] = useState<Array<{ kind: string; ok: boolean; detail: string }> | null>(
    null,
  );
  const [outreach, setOutreach] = useState({
    profileId: "",
    channel: "whatsapp",
    trigger: "cart_abandoned" as OutreachTrigger,
    message: "",
  });

  const assistant = useMemo(
    () => assistants.find((a) => a.id === assistantId) ?? assistants[0] ?? null,
    [assistants, assistantId],
  );
  const [tuning, setTuning] = useState({
    industry: "generic",
    complianceMode: "none",
    abEnabled: false,
    abSplit: 50,
    personaB: "",
    greetingB: "",
    handoffThreshold: 0.35,
  });

  useEffect(() => {
    if (!assistant) return;
    setTuning({
      industry: assistant.industry || "generic",
      complianceMode: assistant.complianceMode || "none",
      abEnabled: assistant.abEnabled,
      abSplit: assistant.abSplit,
      personaB: assistant.personaB,
      greetingB: assistant.greetingB,
      handoffThreshold: assistant.handoffThreshold || 0.35,
    });
  }, [assistant]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getAdvanced({ data: { idToken: await idToken() } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load advanced data.");
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async <T,>(fn: () => Promise<T>, success?: string): Promise<T | null> => {
    setBusy(true);
    try {
      const result = await fn();
      if (success) toast.success(success);
      return result;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveTuning = async () => {
    if (!assistant) return;
    const result = await run(
      async () =>
        upsertAssistant({
          data: {
            idToken: await idToken(),
            id: assistant.id,
            name: assistant.name,
            ...(assistant.department ? { department: assistant.department } : {}),
            persona: assistant.persona,
            greeting: assistant.greeting,
            language: assistant.language,
            allowedDomains: assistant.allowedDomains,
            enabled: assistant.enabled,
            industry: tuning.industry,
            complianceMode: tuning.complianceMode,
            abEnabled: tuning.abEnabled,
            abSplit: tuning.abSplit,
            personaB: tuning.personaB,
            greetingB: tuning.greetingB,
            handoffThreshold: tuning.handoffThreshold,
          },
        }),
      "Advanced settings saved.",
    );
    if (result) onAssistantsChanged(result.assistants as unknown as T[]);
  };

  if (loading || !data) {
    return <div className="h-72 animate-pulse rounded-2xl border border-border/50 bg-card/40" />;
  }

  const forecast = data.forecast;
  const resolution = data.resolution;

  return (
    <div className="space-y-6">
      {/* ---------------- Assistant tuning + one-click deploy ---------------- */}
      <Card
        title="Assistant intelligence settings"
        icon={<Gauge className="size-4" />}
        note="Industry playbook, compliance guardrails, response A/B testing and when the AI should stop guessing and fetch a human."
      >
        {assistants.length === 0 ? (
          <p className="text-sm text-muted-foreground">Create an assistant first.</p>
        ) : (
          <div className="space-y-4">
            <select
              className={select}
              value={assistant?.id ?? ""}
              onChange={(e) => setAssistantId(e.target.value)}
            >
              {assistants.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Industry module</p>
                {can("industry_modules") ? (
                  <select
                    className={select}
                    value={tuning.industry}
                    onChange={(e) => setTuning({ ...tuning, industry: e.target.value })}
                  >
                    {INDUSTRY_MODULES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Locked feature="industry_modules" />
                )}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {INDUSTRY_MODULES.find((m) => m.id === tuning.industry)
                    ?.starters.slice(0, 2)
                    .join(" · ")}
                </p>
              </div>

              <div>
                <p className="mb-1 text-xs text-muted-foreground">Compliance mode</p>
                {can("compliance") ? (
                  <select
                    className={select}
                    value={tuning.complianceMode}
                    onChange={(e) => setTuning({ ...tuning, complianceMode: e.target.value })}
                  >
                    {COMPLIANCE_MODES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Locked feature="compliance" />
                )}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {COMPLIANCE_MODES.find((m) => m.id === tuning.complianceMode)?.description}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-border/50 bg-background/40 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">Human handoff threshold</p>
                  <p className="text-xs text-muted-foreground">
                    Below {Math.round(tuning.handoffThreshold * 100)}% confidence the AI escalates
                    instead of guessing, and passes the full context across.
                  </p>
                </div>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  className="w-24"
                  value={Math.round(tuning.handoffThreshold * 100)}
                  onChange={(e) =>
                    setTuning({
                      ...tuning,
                      handoffThreshold: Math.min(1, Math.max(0, Number(e.target.value) / 100)),
                    })
                  }
                />
              </div>
              {!can("human_handoff") && (
                <div className="mt-3">
                  <Locked feature="human_handoff" />
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border/50 bg-background/40 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">A/B test response styles</p>
                  <p className="text-xs text-muted-foreground">
                    Live traffic is split deterministically, so a customer never switches style
                    mid-conversation.
                  </p>
                </div>
                <Switch
                  checked={tuning.abEnabled}
                  disabled={!can("ab_testing")}
                  onCheckedChange={(v) => setTuning({ ...tuning, abEnabled: v })}
                />
              </div>
              {tuning.abEnabled && (
                <div className="mt-3 space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground">Traffic to A (%)</span>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      className="w-24"
                      value={tuning.abSplit}
                      onChange={(e) =>
                        setTuning({
                          ...tuning,
                          abSplit: Math.min(100, Math.max(0, Number(e.target.value))),
                        })
                      }
                    />
                  </div>
                  <Textarea
                    rows={3}
                    placeholder="Variant B persona — e.g. shorter, more direct, sales-led"
                    value={tuning.personaB}
                    onChange={(e) => setTuning({ ...tuning, personaB: e.target.value })}
                  />
                  <Input
                    placeholder="Variant B greeting (optional)"
                    value={tuning.greetingB}
                    onChange={(e) => setTuning({ ...tuning, greetingB: e.target.value })}
                  />
                </div>
              )}
              {!can("ab_testing") && (
                <div className="mt-3">
                  <Locked feature="ab_testing" />
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="hero" disabled={busy} onClick={() => void saveTuning()}>
                {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                Save settings
              </Button>
              {can("ab_testing") && (
                <Button
                  size="sm"
                  variant="silver"
                  disabled={busy || !assistant}
                  onClick={async () => {
                    const result = await run(async () =>
                      getAbStats({
                        data: { idToken: await idToken(), assistantId: assistant?.id ?? "" },
                      }),
                    );
                    if (result) setAb(result.stats);
                  }}
                >
                  <FlaskConical className="mr-2 size-4" /> View A/B results
                </Button>
              )}
              {can("quick_deploy") && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy || !assistant}
                  onClick={async () => {
                    const result = await run(
                      async () =>
                        quickDeploy({
                          data: { idToken: await idToken(), assistantId: assistant?.id ?? "" },
                        }),
                      "Deploy check complete.",
                    );
                    if (result) setDeploy(result.results);
                  }}
                >
                  <Rocket className="mr-2 size-4" /> One-click deploy all channels
                </Button>
              )}
            </div>

            {deploy && (
              <ul className="space-y-1 text-xs">
                {deploy.length === 0 && (
                  <li className="text-muted-foreground">
                    No channels connected to this assistant yet.
                  </li>
                )}
                {deploy.map((r) => (
                  <li key={r.kind} className="flex gap-2">
                    <Badge variant={r.ok ? "secondary" : "destructive"} className="text-[10px]">
                      {r.kind}
                    </Badge>
                    <span className="text-muted-foreground">{r.detail}</span>
                  </li>
                ))}
              </ul>
            )}

            {ab && (
              <div className="overflow-x-auto rounded-xl border border-border/50">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="bg-card/60 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Variant</th>
                      <th className="px-3 py-2">Conversations</th>
                      <th className="px-3 py-2">Confirmed</th>
                      <th className="px-3 py-2">Escalated</th>
                      <th className="px-3 py-2">Leads</th>
                      <th className="px-3 py-2">Conversion</th>
                      <th className="px-3 py-2">Avg confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ab.map((row) => (
                      <tr key={row.variant} className="border-t border-border/40">
                        <td className="px-3 py-2 font-medium">{row.variant}</td>
                        <td className="px-3 py-2">{row.conversations}</td>
                        <td className="px-3 py-2">
                          {row.confirmed} ({row.confirmedRate}%)
                        </td>
                        <td className="px-3 py-2">{row.escalated}</td>
                        <td className="px-3 py-2">{row.leads}</td>
                        <td className="px-3 py-2">{row.conversionRate}%</td>
                        <td className="px-3 py-2">{row.avgConfidence}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* ---------------- Resolution transparency ---------------- */}
      <Card
        title="Resolution transparency"
        icon={<BadgeCheck className="size-4" />}
        note="We only count a resolution when the customer actually confirms it. Silence is shown separately and never billed as success."
      >
        {!can("resolution_dashboard") ? (
          <Locked feature="resolution_dashboard" />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(["confirmed", "assumed", "escalated", "open"] as ResolutionKind[]).map((kind) => (
                <div
                  key={kind}
                  className="rounded-xl border border-border/50 bg-background/40 p-3"
                  title={RESOLUTION_HELP[kind]}
                >
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    {RESOLUTION_LABEL[kind]}
                  </p>
                  <p className="mt-1 text-xl font-semibold">{resolution[kind]}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              True confirmed rate:{" "}
              <span className="font-medium text-foreground">{resolution.confirmedRate}%</span> of{" "}
              {resolution.total} conversations. A platform that billed &ldquo;assumed
              resolutions&rdquo; would have charged you for {resolution.wouldHaveBilled}.
            </p>
            <div className="mt-4 max-h-72 overflow-y-auto rounded-xl border border-border/50">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="sticky top-0 bg-card/80 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Customer</th>
                    <th className="px-3 py-2">Channel</th>
                    <th className="px-3 py-2">Outcome</th>
                    <th className="px-3 py-2">Confidence</th>
                    <th className="px-3 py-2">Correct</th>
                  </tr>
                </thead>
                <tbody>
                  {resolution.rows.map((row) => (
                    <tr key={row.conversationId} className="border-t border-border/40">
                      <td className="px-3 py-2">{row.contactName}</td>
                      <td className="px-3 py-2">{row.channel}</td>
                      <td className="px-3 py-2">
                        {RESOLUTION_LABEL[row.resolution as ResolutionKind] ?? row.resolution}
                      </td>
                      <td className="px-3 py-2">{Math.round(row.confidence * 100)}%</td>
                      <td className="px-3 py-2">
                        <select
                          className="rounded border border-border/60 bg-background/60 px-2 py-1"
                          value={row.resolution}
                          disabled={busy}
                          onChange={async (e) => {
                            const result = await run(
                              async () =>
                                setResolutionFn({
                                  data: {
                                    idToken: await idToken(),
                                    conversationId: row.conversationId,
                                    resolution: e.target.value as ResolutionKind,
                                  },
                                }),
                              "Outcome updated.",
                            );
                            if (result) setData({ ...data, resolution: result.resolution });
                          }}
                        >
                          {(["open", "confirmed", "assumed", "escalated"] as ResolutionKind[]).map(
                            (k) => (
                              <option key={k} value={k}>
                                {RESOLUTION_LABEL[k]}
                              </option>
                            ),
                          )}
                        </select>
                      </td>
                    </tr>
                  ))}
                  {resolution.rows.length === 0 && (
                    <tr>
                      <td className="px-3 py-3 text-muted-foreground" colSpan={5}>
                        No conversations yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* ---------------- Human handoff queue ---------------- */}
      <Card
        title="Human handoff queue"
        icon={<Radio className="size-4" />}
        note="When the AI is unsure it escalates and hands over everything: the thread, the cross-channel history and why it stepped back."
      >
        {!can("human_handoff") ? (
          <Locked feature="human_handoff" />
        ) : data.handoffs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing waiting — the AI is handling every conversation confidently.
          </p>
        ) : (
          <ul className="space-y-2">
            {data.handoffs.map((h) => (
              <li
                key={h.id}
                className="rounded-xl border border-border/50 bg-background/40 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {h.contactName} · {h.channel}
                  </span>
                  <div className="flex items-center gap-2">
                    <Badge variant={h.status === "open" ? "destructive" : "secondary"}>
                      {h.status}
                    </Badge>
                    <Badge variant="outline">{Math.round(h.confidence * 100)}% confident</Badge>
                  </div>
                </div>
                <p className="mt-1 text-muted-foreground">{h.reason}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="silver"
                    disabled={busy}
                    onClick={async () => {
                      const result = await run(async () =>
                        readHandoffContext({ data: { idToken: await idToken(), id: h.id } }),
                      );
                      if (result) setContext(result);
                    }}
                  >
                    Open full context
                  </Button>
                  {(["claimed", "closed"] as const).map((status) => (
                    <Button
                      key={status}
                      size="sm"
                      variant="ghost"
                      disabled={busy || h.status === status}
                      onClick={async () => {
                        const result = await run(
                          async () =>
                            updateHandoff({ data: { idToken: await idToken(), id: h.id, status } }),
                          status === "closed" ? "Closed and marked resolved." : "Claimed.",
                        );
                        if (result) setData({ ...data, handoffs: result.handoffs });
                      }}
                    >
                      {status === "claimed" ? "Claim" : "Close as resolved"}
                    </Button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}

        {context && (
          <div className="mt-4 rounded-xl border border-primary/40 bg-primary/5 p-4 text-xs">
            <div className="flex items-center justify-between">
              <p className="font-medium">
                Context transfer · {context.profile?.name ?? context.handoff.contactName}
              </p>
              <Button size="sm" variant="ghost" onClick={() => setContext(null)}>
                Close
              </Button>
            </div>
            {context.profile && (
              <p className="mt-1 text-muted-foreground">
                Channels: {context.profile.channels.join(", ")} · {context.profile.messages}{" "}
                messages across {context.profile.conversations} conversations
                {context.profile.email ? ` · ${context.profile.email}` : ""}
              </p>
            )}
            <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
              {(context.crossChannel.length ? context.crossChannel : context.thread).map((m) => (
                <div key={m.id}>
                  <span className="font-medium">
                    {m.role === "user" ? "Customer" : "AI"} · {m.channel}
                  </span>
                  <p className="text-muted-foreground">{m.text}</p>
                </div>
              ))}
            </div>
            {context.audit.length > 0 && (
              <div className="mt-3 border-t border-border/50 pt-2">
                <p className="font-medium">Why the AI acted this way</p>
                <ul className="mt-1 space-y-1 text-muted-foreground">
                  {context.audit.slice(0, 6).map((a) => (
                    <li key={a.id}>• {a.reason}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* ---------------- Unified profiles + proactive outreach ---------------- */}
      <Card
        title="Unified customer profiles"
        icon={<UserRound className="size-4" />}
        note="One memory per person across the widget, WhatsApp, Messenger, Instagram, Telegram and voice — plus consent controls for proactive messages."
      >
        {!can("unified_memory") ? (
          <Locked feature="unified_memory" />
        ) : data.profiles.length === 0 ? (
          <p className="text-sm text-muted-foreground">No customers yet.</p>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {data.profiles.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-border/50 bg-background/40 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{p.name}</span>
                  <div className="flex flex-wrap items-center gap-1">
                    {p.channels.map((c) => (
                      <Badge key={c} variant="secondary" className="text-[10px]">
                        {c}
                      </Badge>
                    ))}
                  </div>
                </div>
                <p className="mt-1 text-muted-foreground">
                  {p.messages} messages · {p.conversations} conversations
                  {p.email ? ` · ${p.email}` : ""}
                  {p.phone ? ` · ${p.phone}` : ""}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="silver"
                    disabled={busy}
                    onClick={async () => {
                      const result = await run(async () =>
                        readProfile({ data: { idToken: await idToken(), profileId: p.id } }),
                      );
                      if (result) setProfileView(result);
                    }}
                  >
                    Cross-channel history
                  </Button>
                  <label className="flex items-center gap-2 text-muted-foreground">
                    <Switch
                      checked={p.optOutChannels.length === 0}
                      disabled={busy}
                      onCheckedChange={async (v) => {
                        const result = await run(
                          async () =>
                            updateConsent({
                              data: {
                                idToken: await idToken(),
                                profileId: p.id,
                                channel: "all",
                                optedOut: !v,
                              },
                            }),
                          v ? "Outreach consent restored." : "Outreach opted out.",
                        );
                        if (result) setData({ ...data, profiles: result.profiles });
                      }}
                    />
                    Outreach allowed
                  </label>
                  {can("proactive") && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setOutreach({ ...outreach, profileId: p.id })}
                    >
                      <Bell className="mr-1 size-3" /> Message them
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {profileView && (
          <div className="mt-4 rounded-xl border border-border/50 bg-background/40 p-3 text-xs">
            <div className="flex items-center justify-between">
              <p className="font-medium">{profileView.profile.name} · full history</p>
              <Button size="sm" variant="ghost" onClick={() => setProfileView(null)}>
                Close
              </Button>
            </div>
            <div className="mt-2 max-h-56 space-y-2 overflow-y-auto">
              {profileView.messages.map((m) => (
                <div key={m.id}>
                  <span className="font-medium">
                    {m.role === "user" ? "Customer" : "AI"} · {m.channel}
                  </span>
                  <p className="text-muted-foreground">{m.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {can("proactive") && outreach.profileId && (
          <div className="mt-4 space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3">
            <p className="text-xs font-medium">Proactive message</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                className={select}
                value={outreach.channel}
                onChange={(e) => setOutreach({ ...outreach, channel: e.target.value })}
              >
                {["whatsapp", "telegram", "messenger", "instagram"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                className={select}
                value={outreach.trigger}
                onChange={(e) =>
                  setOutreach({ ...outreach, trigger: e.target.value as OutreachTrigger })
                }
              >
                {(Object.keys(OUTREACH_TRIGGER_LABEL) as OutreachTrigger[]).map((t) => (
                  <option key={t} value={t}>
                    {OUTREACH_TRIGGER_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            <Textarea
              rows={3}
              placeholder="Hi Ada — you left two items in your cart. Want me to hold them for you?"
              value={outreach.message}
              onChange={(e) => setOutreach({ ...outreach, message: e.target.value })}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="hero"
                disabled={busy || !assistant || outreach.message.trim().length < 2}
                onClick={async () => {
                  const result = await run(
                    async () =>
                      runOutreach({
                        data: {
                          idToken: await idToken(),
                          profileId: outreach.profileId,
                          assistantId: assistant?.id ?? "",
                          channel: outreach.channel as "whatsapp",
                          trigger: outreach.trigger,
                          message: outreach.message,
                        },
                      }),
                    "Outreach processed.",
                  );
                  if (result) {
                    setData({ ...data, outreach: result.outreach });
                    setOutreach({ ...outreach, message: "" });
                    toast.message(result.record.detail);
                  }
                }}
              >
                Send
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setOutreach({ ...outreach, profileId: "" })}
              >
                Cancel
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Consent and the 24-hour WhatsApp service window are enforced on the server — opted-out
              customers are never messaged.
            </p>
          </div>
        )}

        {data.outreach.length > 0 && (
          <ul className="mt-4 space-y-1 text-[11px] text-muted-foreground">
            {data.outreach.slice(0, 8).map((o) => (
              <li key={o.id}>
                {new Date(o.createdAt).toLocaleString()} · {o.contactName} · {o.channel} ·{" "}
                <span className="text-foreground">{o.status}</span> — {o.detail}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* ---------------- Forecast ---------------- */}
      <Card
        title="Usage forecast & bill prediction"
        icon={<Activity className="size-4" />}
        note="Straight-line projection from this cycle's real usage — no surprise invoices."
      >
        {!can("forecasting") ? (
          <Locked feature="forecasting" />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-border/50 bg-background/40 p-3">
                <p className="text-[11px] uppercase text-muted-foreground">Used this cycle</p>
                <p className="mt-1 text-xl font-semibold">
                  {forecast.messagesUsed.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/40 p-3">
                <p className="text-[11px] uppercase text-muted-foreground">Projected</p>
                <p className="mt-1 text-xl font-semibold">
                  {forecast.projectedMessages.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/40 p-3">
                <p className="text-[11px] uppercase text-muted-foreground">Included</p>
                <p className="mt-1 text-xl font-semibold">
                  {forecast.messagesIncluded < 0 ? "∞" : forecast.messagesIncluded.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/40 p-3">
                <p className="text-[11px] uppercase text-muted-foreground">Predicted bill</p>
                <p className="mt-1 text-xl font-semibold">${forecast.projectedTotal.toFixed(2)}</p>
              </div>
            </div>
            <p
              className={`mt-3 text-xs ${
                forecast.level === "over"
                  ? "text-destructive"
                  : forecast.level === "approaching"
                    ? "text-neon"
                    : "text-muted-foreground"
              }`}
            >
              {forecast.alert}
            </p>
          </>
        )}
      </Card>

      {/* ---------------- Audit trail ---------------- */}
      <Card
        title="Explainable AI audit trail"
        icon={<ShieldCheck className="size-4" />}
        note="Plain-language reasons for every AI decision — what it answered, why it escalated, what compliance blocked."
      >
        {!can("audit_explain") ? (
          <Locked feature="audit_explain" />
        ) : data.audit.length === 0 ? (
          <p className="text-sm text-muted-foreground">No AI decisions recorded yet.</p>
        ) : (
          <ul className="max-h-72 space-y-2 overflow-y-auto text-xs">
            {data.audit.map((a) => (
              <li key={a.id} className="rounded-xl border border-border/50 bg-background/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="text-[10px]">
                    {a.action.replace(/_/g, " ")}
                  </Badge>
                  <span className="text-muted-foreground">
                    {new Date(a.createdAt).toLocaleString()} · {Math.round(a.confidence * 100)}%
                  </span>
                </div>
                <p className="mt-1 text-muted-foreground">{a.reason}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
