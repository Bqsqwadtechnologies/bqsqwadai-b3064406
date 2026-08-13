/**
 * Admin — Referral program control.
 *
 * Program rules, tasks, leaderboard, participants, point adjustments, reward
 * issuing/payout status and period finalisation. Every action calls a
 * server-verified admin endpoint; nothing is decided in the browser.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminAdjustReferralPoints,
  adminFinaliseReferralPeriod,
  adminIssueReferralReward,
  adminSeedOfficialReferralAccounts,
  adminSetReferralBlocked,
  adminSetReferralRewardStatus,
  deleteReferralTask,
  getReferralAdminState,
  saveReferralProgramConfig,
  saveReferralTask,
} from "@/lib/referral-program.functions";
import { REWARD_TYPES, type ReferralConfig, type RewardType } from "@/lib/referral-program";

type State = Awaited<ReturnType<typeof getReferralAdminState>>;

async function token(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Sign in again.");
  return current.getIdToken();
}

export function AdminReferralProgram() {
  const [state, setState] = useState<State | null>(null);
  const [config, setConfig] = useState<ReferralConfig | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(true);

  const load = useCallback(
    async (query = "") => {
      setBusy(true);
      try {
        const next = await getReferralAdminState({ data: { idToken: await token(), search: query } });
        setState(next);
        setConfig(next.config);
      } catch {
        toast.error("Could not load the referral program.");
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!config) return;
    try {
      await saveReferralProgramConfig({ data: { idToken: await token(), config } });
      toast.success("Referral rules saved — they apply immediately.");
      await load(search);
    } catch {
      toast.error("Could not save the referral rules.");
    }
  };

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      await load(search);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That action failed.");
    }
  };

  if (busy && !state) {
    return (
      <Section>
        <div className="flex justify-center py-10">
          <Loader2 className="size-6 animate-spin text-neon" />
        </div>
      </Section>
    );
  }
  if (!state || !config) return null;

  return (
    <Section eyebrow="Growth" title="Referral program" className="pt-8">
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        <Stat label="Participants" value={state.stats.participants} />
        <Stat label="Referrals" value={state.stats.totalReferrals} />
        <Stat label="Subscribed" value={state.stats.subscribedReferrals} />
        <Stat label="Points" value={state.stats.totalPoints} />
        <Stat label="Rewards pending" value={state.stats.rewardsPending} />
        <Stat label="Cash outstanding" value={state.stats.cashOutstanding} />
      </div>

      <Tabs defaultValue="rules">
        <TabsList className="flex-wrap">
          <TabsTrigger value="rules">Rules</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="people">Participants</TabsTrigger>
          <TabsTrigger value="rewards">Rewards</TabsTrigger>
          <TabsTrigger value="periods">Competitions</TabsTrigger>
        </TabsList>

        {/* Rules --------------------------------------------------------- */}
        <TabsContent value="rules" className="mt-4 space-y-4">
          <div className="panel grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            <Toggle
              label="Program enabled"
              checked={config.enabled}
              onChange={(v) => setConfig({ ...config, enabled: v })}
            />
            <Toggle
              label="Show country on leaderboard"
              checked={config.showCountry}
              onChange={(v) => setConfig({ ...config, showCountry: v })}
            />
            <Toggle
              label="Label official automated accounts publicly"
              checked={config.showOfficialLabel}
              onChange={(v) => setConfig({ ...config, showOfficialLabel: v })}
            />
            <Toggle
              label="Tokens as a reward"
              checked={config.tokensEnabled}
              onChange={(v) => setConfig({ ...config, tokensEnabled: v })}
            />
            <Toggle
              label="Tickets as a reward"
              checked={config.ticketsEnabled}
              onChange={(v) => setConfig({ ...config, ticketsEnabled: v })}
            />
            <Toggle
              label="Airtime as a reward"
              checked={config.airtimeEnabled}
              onChange={(v) => setConfig({ ...config, airtimeEnabled: v })}
            />
            <Num
              label="Join points — referrer"
              value={config.joinPointsReferrer}
              onChange={(v) => setConfig({ ...config, joinPointsReferrer: v })}
            />
            <Num
              label="Join points — invited user"
              value={config.joinPointsInvitee}
              onChange={(v) => setConfig({ ...config, joinPointsInvitee: v })}
            />
            <Num
              label="Subscription points — referrer"
              value={config.subscriptionPointsReferrer}
              onChange={(v) => setConfig({ ...config, subscriptionPointsReferrer: v })}
            />
            <Num
              label="Subscription points — invited user"
              value={config.subscriptionPointsInvitee}
              onChange={(v) => setConfig({ ...config, subscriptionPointsInvitee: v })}
            />
            <Num
              label="Milestone — subscribed referrals"
              value={config.milestone.referrals}
              onChange={(v) => setConfig({ ...config, milestone: { ...config.milestone, referrals: v } })}
            />
            <Num
              label="Milestone bonus points"
              value={config.milestone.points}
              onChange={(v) => setConfig({ ...config, milestone: { ...config.milestone, points: v } })}
            />
            <Num
              label="Leaderboard size"
              value={config.leaderboardSize}
              onChange={(v) => setConfig({ ...config, leaderboardSize: v })}
            />
          </div>

          {(["daily", "weekly", "monthly"] as const).map((period) => (
            <div key={period} className="panel space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-semibold capitalize">{period} competition</p>
                <div className="flex items-center gap-4">
                  <Toggle
                    label="Enabled"
                    checked={config[period].enabled}
                    onChange={(v) =>
                      setConfig({ ...config, [period]: { ...config[period], enabled: v } })
                    }
                  />
                  <Num
                    label="Winners"
                    value={config[period].winners}
                    onChange={(v) =>
                      setConfig({ ...config, [period]: { ...config[period], winners: v } })
                    }
                  />
                </div>
              </div>
              <div className="space-y-2">
                {config[period].slots.map((slot, index) => (
                  <div key={`${period}-${index}`} className="flex flex-wrap items-end gap-2">
                    <Num
                      label="Rank"
                      value={slot.rank}
                      onChange={(v) => {
                        const slots = [...config[period].slots];
                        slots[index] = { ...slot, rank: v };
                        setConfig({ ...config, [period]: { ...config[period], slots } });
                      }}
                    />
                    <div>
                      <Label className="text-xs">Type</Label>
                      <select
                        className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                        value={slot.type}
                        onChange={(e) => {
                          const slots = [...config[period].slots];
                          slots[index] = { ...slot, type: e.target.value as RewardType };
                          setConfig({ ...config, [period]: { ...config[period], slots } });
                        }}
                      >
                        {REWARD_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Num
                      label="Amount"
                      value={slot.amount}
                      onChange={(v) => {
                        const slots = [...config[period].slots];
                        slots[index] = { ...slot, amount: v };
                        setConfig({ ...config, [period]: { ...config[period], slots } });
                      }}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const slots = config[period].slots.filter((_, i) => i !== index);
                        setConfig({ ...config, [period]: { ...config[period], slots } });
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
                <Button
                  size="sm"
                  variant="silver"
                  onClick={() =>
                    setConfig({
                      ...config,
                      [period]: {
                        ...config[period],
                        slots: [
                          ...config[period].slots,
                          {
                            rank: config[period].slots.length + 1,
                            type: "credits" as RewardType,
                            amount: 50,
                            currency: "USD",
                          },
                        ],
                      },
                    })
                  }
                >
                  <Plus className="mr-2 size-4" /> Add reward slot
                </Button>
              </div>
            </div>
          ))}

          <div className="panel space-y-2 p-5">
            <Label className="text-xs">Extra note shown under the published terms</Label>
            <Textarea
              value={config.termsNote}
              onChange={(e) => setConfig({ ...config, termsNote: e.target.value })}
              rows={3}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="hero" onClick={() => void save()}>
              <Save className="mr-2 size-4" /> Save rules
            </Button>
            <Button variant="silver" onClick={() => void load(search)}>
              <RefreshCw className="mr-2 size-4" /> Reload
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void act(
                  async () =>
                    adminSeedOfficialReferralAccounts({ data: { idToken: await token() } }),
                  "Official automated accounts synced.",
                )
              }
            >
              Sync official accounts
            </Button>
          </div>
        </TabsContent>

        {/* Tasks --------------------------------------------------------- */}
        <TabsContent value="tasks" className="mt-4 space-y-3">
          <TaskEditor onSaved={() => void load(search)} />
          {state.tasks.map((task) => (
            <div key={task.id} className="panel flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-[220px] flex-1">
                <p className="font-semibold">
                  {task.name} {task.active ? null : <Badge variant="secondary">inactive</Badge>}
                </p>
                <p className="text-sm text-muted-foreground">{task.description}</p>
                <p className="text-xs text-muted-foreground">
                  {task.points} points · max {task.maxCompletions || "∞"} · daily{" "}
                  {task.dailyLimit || "∞"} · level {task.minLevel}+ · {task.verification}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void act(
                    async () => deleteReferralTask({ data: { idToken: await token(), id: task.id } }),
                    "Task deleted.",
                  )
                }
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </TabsContent>

        {/* Participants -------------------------------------------------- */}
        <TabsContent value="people" className="mt-4 space-y-3">
          <div className="flex gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, code, country or user id"
            />
            <Button variant="silver" onClick={() => void load(search)}>
              Search
            </Button>
          </div>
          {state.profiles.map((p) => (
            <ParticipantRow key={p.uid} profile={p} onDone={() => void load(search)} />
          ))}
        </TabsContent>

        {/* Rewards ------------------------------------------------------- */}
        <TabsContent value="rewards" className="mt-4 space-y-3">
          {state.rewards.length === 0 ? (
            <p className="panel p-5 text-sm text-muted-foreground">No rewards issued yet.</p>
          ) : (
            state.rewards.map((r) => (
              <div key={r.id} className="panel flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-[220px] flex-1">
                  <p className="font-semibold capitalize">
                    {r.amount} {r.type}{" "}
                    <span className="text-xs text-muted-foreground">
                      {r.displayName || r.uid}
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">{r.reason}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.source} · {new Date(r.createdAt).toLocaleString()}
                  </p>
                </div>
                <Badge variant={r.status === "paid" ? "default" : "secondary"}>{r.status}</Badge>
                {(["paid", "reversed"] as const).map((status) => (
                  <Button
                    key={status}
                    size="sm"
                    variant="outline"
                    disabled={r.status === status}
                    onClick={() =>
                      void act(
                        async () =>
                          adminSetReferralRewardStatus({
                            data: { idToken: await token(), id: r.id, status },
                          }),
                        `Reward marked ${status}.`,
                      )
                    }
                  >
                    Mark {status}
                  </Button>
                ))}
              </div>
            ))
          )}
        </TabsContent>

        {/* Competitions -------------------------------------------------- */}
        <TabsContent value="periods" className="mt-4 space-y-4">
          <div className="panel flex flex-wrap gap-2 p-5">
            {(["daily", "weekly", "monthly"] as const).map((period) => (
              <Button
                key={period}
                variant="silver"
                onClick={() =>
                  void act(
                    async () =>
                      adminFinaliseReferralPeriod({ data: { idToken: await token(), period } }),
                    `${period} competition finalised.`,
                  )
                }
              >
                Finalise {period} now
              </Button>
            ))}
          </div>
          <div className="panel divide-y divide-border/60">
            {state.monthly.map((row) => (
              <div key={row.uid} className="flex items-center gap-3 px-4 py-2 text-sm">
                <span className="w-8 font-bold text-muted-foreground">#{row.rank}</span>
                <span className="flex-1 truncate">
                  {row.displayName}
                  {row.official ? (
                    <Badge variant="secondary" className="ml-2">
                      official automated
                    </Badge>
                  ) : null}
                </span>
                <span className="font-bold text-neon">{row.points}</span>
              </div>
            ))}
          </div>
          <div className="panel divide-y divide-border/60">
            {state.periods.map((p) => (
              <div key={p.id} className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm">
                <span className="capitalize">
                  {p.period} · {p.key}
                </span>
                <span className="text-muted-foreground">
                  {p.winners} winners · {new Date(p.finalisedAt).toLocaleString()} · {p.finalisedBy}
                </span>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </Section>
  );
}

function ParticipantRow({
  profile,
  onDone,
}: {
  profile: State["profiles"][number];
  onDone: () => void;
}) {
  const [points, setPoints] = useState(0);
  const [reason, setReason] = useState("");
  const [rewardType, setRewardType] = useState<RewardType>("credits");
  const [amount, setAmount] = useState(0);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    if (reason.trim().length < 6) {
      toast.error("A reason of at least 6 characters is required.");
      return;
    }
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      setReason("");
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 font-semibold">
          {profile.displayName || profile.uid}{" "}
          <span className="font-mono text-xs text-muted-foreground">{profile.code}</span>
          {profile.accountType === "OFFICIAL_AUTOMATED" ? (
            <Badge variant="secondary" className="ml-2">
              official automated
            </Badge>
          ) : null}
          {profile.blocked ? (
            <Badge variant="destructive" className="ml-2">
              blocked
            </Badge>
          ) : null}
        </p>
        <span className="text-sm text-muted-foreground">
          {profile.points} pts · {profile.referrals} referrals · {profile.subscribedReferrals}{" "}
          subscribed
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[200px] flex-1">
          <Label className="text-xs">Reason (required, audited)</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <Num label="Point adjustment" value={points} onChange={setPoints} />
        <Button
          size="sm"
          variant="silver"
          disabled={busy || points === 0}
          onClick={() =>
            void run(
              async () =>
                adminAdjustReferralPoints({
                  data: { idToken: await token(), uid: profile.uid, points, reason },
                }),
              "Points adjusted.",
            )
          }
        >
          Adjust
        </Button>
        <div>
          <Label className="text-xs">Reward</Label>
          <select
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            value={rewardType}
            onChange={(e) => setRewardType(e.target.value as RewardType)}
          >
            {REWARD_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <Num label="Amount" value={amount} onChange={setAmount} />
        <Button
          size="sm"
          variant="hero"
          disabled={busy || amount <= 0}
          onClick={() =>
            void run(
              async () =>
                adminIssueReferralReward({
                  data: {
                    idToken: await token(),
                    uid: profile.uid,
                    type: rewardType,
                    amount,
                    reason,
                  },
                }),
              "Reward issued.",
            )
          }
        >
          Issue reward
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void run(
              async () =>
                adminSetReferralBlocked({
                  data: {
                    idToken: await token(),
                    uid: profile.uid,
                    blocked: !profile.blocked,
                    reason,
                  },
                }),
              profile.blocked ? "Participant unblocked." : "Participant blocked.",
            )
          }
        >
          {profile.blocked ? "Unblock" : "Block"}
        </Button>
      </div>
    </div>
  );
}

function TaskEditor({ onSaved }: { onSaved: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [points, setPoints] = useState(10);
  const [url, setUrl] = useState("");
  const [maxCompletions, setMax] = useState(1);
  const [dailyLimit, setDaily] = useState(0);
  const [minLevel, setMinLevel] = useState(1);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (name.trim().length < 3) {
      toast.error("Give the task a name.");
      return;
    }
    setBusy(true);
    try {
      await saveReferralTask({
        data: {
          idToken: await token(),
          task: {
            name,
            description,
            points,
            url,
            maxCompletions,
            dailyLimit,
            minLevel,
            active: true,
            verification: "self-declared",
          },
        },
      });
      toast.success("Task saved.");
      setName("");
      setDescription("");
      onSaved();
    } catch {
      toast.error("Could not save the task.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel grid gap-3 p-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Label className="text-xs">Task name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="sm:col-span-2">
        <Label className="text-xs">Description</Label>
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
      </div>
      <Num label="Points" value={points} onChange={setPoints} />
      <div>
        <Label className="text-xs">Link (optional)</Label>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} />
      </div>
      <Num label="Max completions (0 = unlimited)" value={maxCompletions} onChange={setMax} />
      <Num label="Daily limit (0 = unlimited)" value={dailyLimit} onChange={setDaily} />
      <Num label="Minimum level" value={minLevel} onChange={setMinLevel} />
      <div className="flex items-end">
        <Button variant="hero" disabled={busy} onClick={() => void save()}>
          {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Plus className="mr-2 size-4" />}
          Add task
        </Button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="panel px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-bold">{value.toLocaleString()}</p>
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label className="text-xs">{label}</Label>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function Num({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input
        type="number"
        className="w-32"
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
      />
    </div>
  );
}
