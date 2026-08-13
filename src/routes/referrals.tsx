/**
 * BQ Sqwad AI — Referral program dashboard.
 *
 * Read-only mirror of the server: code, link, points, level, leaderboards,
 * tasks, rewards, history, notifications and the published terms. Nothing here
 * decides a point or a reward.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Check,
  Copy,
  Gift,
  Loader2,
  RefreshCw,
  Share2,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getFirebaseAuth } from "@/lib/firebase";
import { completeReferralTask, getMyReferralProgram } from "@/lib/referral-program.functions";
import { REFERRAL_TERMS, type PeriodType } from "@/lib/referral-program";

export const Route = createFileRoute("/referrals")({
  head: () => ({
    meta: [
      { title: "Referral program — earn with BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Invite people to BQ Sqwad AI, earn referral points for every verified join and subscription, climb the daily, weekly and monthly leaderboards and collect rewards.",
      },
      { property: "og:title", content: "Referral program — earn with BQ Sqwad AI" },
      {
        property: "og:description",
        content:
          "Your referral code, points, level, leaderboard rank, tasks and rewards in one dashboard.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReferralsPage,
});

type Data = Awaited<ReturnType<typeof getMyReferralProgram>>;

function ReferralsPage() {
  return (
    <Layout>
      <RequireAuth>
        <ReferralDashboard />
      </RequireAuth>
    </Layout>
  );
}

function ReferralDashboard() {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(true);
  const [copied, setCopied] = useState(false);
  const [claiming, setClaiming] = useState<string | null>(null);

  const load = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setBusy(true);
    try {
      const idToken = await current.getIdToken();
      setData(await getMyReferralProgram({ data: { idToken } }));
    } catch {
      toast.error("Could not load your referral dashboard. Please try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const copy = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success("Referral link copied.");
    } catch {
      toast.error("Copy failed — select the link and copy it manually.");
    }
  };

  const share = async () => {
    if (!data) return;
    const text = `Join me on BQ Sqwad AI — AI chat, live voice, video and animation in one app: ${data.link}`;
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await (navigator as Navigator & { share: (d: ShareData) => Promise<void> }).share({
          title: "BQ Sqwad AI",
          text,
          url: data.link,
        });
        return;
      } catch {
        /* user cancelled — fall through to copy */
      }
    }
    await copy();
  };

  const claim = async (taskId: string) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setClaiming(taskId);
    try {
      const idToken = await current.getIdToken();
      const result = await completeReferralTask({ data: { idToken, taskId } });
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
      await load();
    } catch {
      toast.error("Could not complete that task right now.");
    } finally {
      setClaiming(null);
    }
  };

  const claimCount = useMemo(() => {
    const map = new Map<string, number>();
    (data?.claims ?? []).forEach((c) => map.set(c.taskId, (map.get(c.taskId) ?? 0) + 1));
    return map;
  }, [data?.claims]);

  if (busy && !data) {
    return (
      <Section>
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-neon" />
        </div>
      </Section>
    );
  }
  if (!data) return null;

  const p = data.profile;

  return (
    <>
      <PageHeader
        eyebrow="Referral program"
        title="Invite, earn and climb"
        description="Every verified join and subscription earns points. Points set your level, your leaderboard rank and the rewards you qualify for."
      />

      <Section className="pt-0">
        <h1 className="sr-only">BQ Sqwad AI referral program dashboard</h1>

        {!data.config.enabled && (
          <div className="panel mb-6 border-amber-500/40 p-4 text-sm text-amber-300">
            The referral program is currently paused. Your code and points are kept safely.
          </div>
        )}

        {/* Code + link */}
        <div className="panel mb-6 space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Your referral code</p>
              <p className="font-mono text-2xl font-bold text-neon">{p.code}</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="hero" onClick={() => void share()}>
                <Share2 className="mr-2 size-4" /> Share
              </Button>
              <Button size="sm" variant="silver" onClick={() => void copy()}>
                {copied ? <Check className="mr-2 size-4" /> : <Copy className="mr-2 size-4" />}
                Copy link
              </Button>
              <Button size="sm" variant="outline" onClick={() => void load()} disabled={busy}>
                <RefreshCw className="mr-2 size-4" /> Refresh
              </Button>
            </div>
          </div>
          <p className="rounded-md bg-muted/30 px-3 py-2 font-mono text-xs break-all">{data.link}</p>
        </div>

        {/* Stats */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Points (all time)" value={p.points} icon={Sparkles} />
          <Stat label="Points this month" value={p.pointsMonthly} />
          <Stat label="Referrals" value={p.referrals} icon={Users} />
          <Stat label="Subscribed referrals" value={p.subscribedReferrals} />
          <Stat label="Monthly rank" value={data.myRanks.monthly || "—"} icon={Trophy} />
          <Stat label="Credits earned" value={p.earnedCredits} icon={Gift} />
        </div>

        {/* Level */}
        <div className="panel mb-6 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Current level</p>
              <p className="text-lg font-semibold">{data.level.name}</p>
              <p className="text-sm text-muted-foreground">{levelBenefit(data)}</p>
            </div>
            {data.level.next ? (
              <div className="text-right text-sm">
                <p className="text-muted-foreground">Next level</p>
                <p className="font-semibold">{data.level.next.name}</p>
                <p className="text-xs text-muted-foreground">
                  {Math.max(0, data.level.next.requiredPoints - p.points)} points and{" "}
                  {Math.max(0, data.level.next.requiredReferrals - p.subscribedReferrals)} subscribed
                  referrals to go
                </p>
              </div>
            ) : (
              <Badge variant="secondary">Highest level reached</Badge>
            )}
          </div>
        </div>

        <Tabs defaultValue="leaderboard">
          <TabsList className="flex-wrap">
            <TabsTrigger value="leaderboard">Leaderboards</TabsTrigger>
            <TabsTrigger value="tasks">Tasks</TabsTrigger>
            <TabsTrigger value="rewards">Rewards</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
            <TabsTrigger value="terms">Rules</TabsTrigger>
          </TabsList>

          <TabsContent value="leaderboard" className="mt-4">
            <Tabs defaultValue="monthly">
              <TabsList>
                <TabsTrigger value="daily">Daily</TabsTrigger>
                <TabsTrigger value="weekly">Weekly</TabsTrigger>
                <TabsTrigger value="monthly">Monthly</TabsTrigger>
                <TabsTrigger value="allTime">All time</TabsTrigger>
              </TabsList>
              {(["daily", "weekly", "monthly", "allTime"] as PeriodType[]).map((period) => (
                <TabsContent key={period} value={period} className="mt-4">
                  <Board rows={data.leaderboards[period]} me={p.uid} />
                </TabsContent>
              ))}
            </Tabs>
          </TabsContent>

          <TabsContent value="tasks" className="mt-4 space-y-3">
            {data.tasks.length === 0 ? (
              <p className="panel p-5 text-sm text-muted-foreground">
                No tasks are running right now. Check back soon.
              </p>
            ) : (
              data.tasks.map((task) => {
                const done = claimCount.get(task.id) ?? 0;
                const maxed = task.maxCompletions > 0 && done >= task.maxCompletions;
                return (
                  <article key={task.id} className="panel flex flex-wrap items-center gap-3 p-4">
                    <div className="min-w-[220px] flex-1">
                      <p className="font-semibold">{task.name}</p>
                      <p className="text-sm text-muted-foreground">{task.description}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {task.points} points
                        {task.dailyLimit > 0 ? ` · up to ${task.dailyLimit}× per day` : ""}
                        {task.minLevel > 1 ? ` · level ${task.minLevel}+` : ""}
                        {done > 0 ? ` · completed ${done}×` : ""}
                      </p>
                    </div>
                    {task.url ? (
                      <Button size="sm" variant="silver" asChild>
                        <a href={task.url} target="_blank" rel="noopener noreferrer">
                          Open
                        </a>
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="hero"
                      disabled={maxed || claiming === task.id}
                      onClick={() => void claim(task.id)}
                    >
                      {claiming === task.id ? (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      ) : null}
                      {maxed ? "Completed" : "Mark complete"}
                    </Button>
                  </article>
                );
              })
            )}
          </TabsContent>

          <TabsContent value="rewards" className="mt-4 space-y-3">
            {data.rewards.length === 0 ? (
              <p className="panel p-5 text-sm text-muted-foreground">
                No rewards yet. Points earned from referrals, tasks and leaderboard placings show up
                here.
              </p>
            ) : (
              data.rewards.map((r) => (
                <article key={r.id} className="panel flex flex-wrap justify-between gap-2 p-4">
                  <div>
                    <p className="font-semibold capitalize">
                      {r.amount} {r.type}
                    </p>
                    <p className="text-sm text-muted-foreground">{r.reason}</p>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <Badge variant={r.status === "paid" ? "default" : "secondary"}>{r.status}</Badge>
                    <p className="mt-1">{new Date(r.createdAt).toLocaleString()}</p>
                  </div>
                </article>
              ))
            )}
          </TabsContent>

          <TabsContent value="history" className="mt-4 space-y-4">
            {data.notifications.length > 0 && (
              <div className="panel p-4">
                <p className="mb-2 text-sm font-semibold">Notifications</p>
                <ul className="space-y-2 text-sm">
                  {data.notifications.map((n) => (
                    <li key={n.id} className="flex flex-wrap justify-between gap-2">
                      <span>
                        <span className="font-medium">{n.title}</span>{" "}
                        <span className="text-muted-foreground">{n.body}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(n.createdAt).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="panel p-4">
              <p className="mb-2 text-sm font-semibold">Points history</p>
              {data.events.length === 0 ? (
                <p className="text-sm text-muted-foreground">No points recorded yet.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {data.events.map((e) => (
                    <li key={e.id} className="flex flex-wrap justify-between gap-2">
                      <span>
                        <span className="font-mono text-neon">
                          {e.points > 0 ? `+${e.points}` : e.points}
                        </span>{" "}
                        {e.reason.replace(/-/g, " ")}{" "}
                        {e.detail ? (
                          <span className="text-muted-foreground">— {e.detail}</span>
                        ) : null}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(e.createdAt).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </TabsContent>

          <TabsContent value="terms" className="mt-4">
            <div className="panel p-5">
              <h2 className="mb-3 text-base font-semibold">Referral program terms</h2>
              <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
                {REFERRAL_TERMS.map((term) => (
                  <li key={term}>{term}</li>
                ))}
              </ol>
              {data.config.termsNote ? (
                <p className="mt-4 text-sm text-muted-foreground">{data.config.termsNote}</p>
              ) : null}
            </div>
          </TabsContent>
        </Tabs>
      </Section>
    </>
  );
}

function levelBenefit(data: Data): string {
  const found = data.config.levels.find((l) => l.name === data.level.name);
  return found?.benefits ?? "";
}

function Stat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number | string;
  icon?: typeof Users;
}) {
  return (
    <div className="panel px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {Icon ? <Icon className="size-3.5" /> : null}
        {label}
      </p>
      <p className="text-xl font-bold">{typeof value === "number" ? value.toLocaleString() : value}</p>
    </div>
  );
}

function Board({
  rows,
  me,
}: {
  rows: Awaited<ReturnType<typeof getMyReferralProgram>>["leaderboards"]["daily"];
  me: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="panel p-5 text-sm text-muted-foreground">
        No points recorded in this period yet — the first invite takes the lead.
      </p>
    );
  }
  return (
    <div className="panel divide-y divide-border/60">
      {rows.map((row) => (
        <div
          key={`${row.rank}-${row.uid}`}
          className={`flex items-center gap-3 px-4 py-3 ${row.uid === me ? "bg-neon/5" : ""}`}
        >
          <span className="w-8 text-sm font-bold text-muted-foreground">#{row.rank}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {row.displayName}
              {row.uid === me ? <span className="ml-2 text-xs text-neon">you</span> : null}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.countryFlag ? `${row.countryFlag} ` : ""}
              {row.country ? `${row.country} · ` : ""}
              {row.subscribedReferrals} subscribed referrals · {row.level}
            </p>
          </div>
          <span className="text-sm font-bold text-neon">{row.points.toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}
