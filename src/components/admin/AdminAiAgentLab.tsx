import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Activity,
  Brain,
  Database,
  FlaskConical,
  Loader2,
  Play,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  getAdminAgentLab,
  runAdminAgentTraining,
  setAdminAgentActive,
  setAdminAgentTraining,
  testAdminAgent,
} from "@/lib/agent-lab.functions";

type Overview = Awaited<ReturnType<typeof getAdminAgentLab>>;

export function AdminAiAgentLab() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [reply, setReply] = useState<{ reply: string; ms: number; modelTier: string } | null>(null);

  const token = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) throw new Error("Sign in as an administrator first.");
    return user.getIdToken();
  };

  const load = async () => {
    try {
      setData(await getAdminAgentLab({ data: { idToken: await token() } }));
    } catch {
      toast.error("Failed to load the AI Agent Lab.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const unsub = getFirebaseAuth().onAuthStateChanged((user) => {
      if (user) void load();
      else setLoading(false);
    });
    return unsub;
  }, []);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That action failed.");
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!data) return null;

  const { config, lastJob } = data;

  return (
    <div className="space-y-6">
      <Card className="panel border-primary/20 bg-primary/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Brain className="size-5 text-primary" />
            BQ Sqwad AI Agent Lab
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border/60 p-3">
            <div>
              <p className="text-sm font-semibold">
                Agent · {config.active ? "Activated" : "Not activated"}
              </p>
              <p className="text-xs text-muted-foreground">
                The trained agent stays off until you activate it explicitly. Knowledge version v
                {config.version}.
              </p>
            </div>
            <Switch
              checked={config.active}
              disabled={busy !== null}
              onCheckedChange={(value) =>
                void act("active", async () => {
                  setData(await setAdminAgentActive({ data: { idToken: await token(), active: value } }));
                  toast.success(value ? "Agent activated." : "Agent deactivated.");
                })
              }
            />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border/60 p-3">
            <div>
              <p className="text-sm font-semibold">
                Training & ingestion · {config.trainingEnabled ? "On" : "Off"}
              </p>
              <p className="text-xs text-muted-foreground">
                Only consented, redacted interactions are ingested. Training keeps running until you
                deactivate it here.
              </p>
            </div>
            <Switch
              checked={config.trainingEnabled}
              disabled={busy !== null}
              onCheckedChange={(value) =>
                void act("training", async () => {
                  setData(
                    await setAdminAgentTraining({ data: { idToken: await token(), enabled: value } }),
                  );
                  toast.success(value ? "Training enabled." : "Training deactivated.");
                })
              }
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Pipeline: consented data → privacy filter → knowledge dataset → agent knowledge layer →
            evaluation. No foundation model is fine-tuned and no provider key is touched.
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Database} label="Eligible samples" value={data.datasetSamples.toLocaleString()} />
        <Stat icon={ShieldCheck} label="Agent knowledge" value={String(data.knowledgeFromAgent)} sub={`${data.knowledgeTotal} total entries`} />
        <Stat
          icon={Activity}
          label="Last evaluation"
          value={lastJob?.evalAfter !== null && lastJob ? `${lastJob.evalAfter}%` : "—"}
          sub={
            data.improvementDelta === null
              ? "No run yet"
              : `${data.improvementDelta >= 0 ? "+" : ""}${data.improvementDelta} vs before`
          }
        />
        <Stat
          icon={FlaskConical}
          label="Last job"
          value={lastJob ? lastJob.status : "none"}
          sub={lastJob ? `${lastJob.samplesAccepted} accepted · ${lastJob.samplesRejected} filtered` : ""}
        />
      </div>

      <Card className="panel">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
            Training jobs
          </CardTitle>
          <Button
            size="sm"
            variant="hero"
            disabled={busy !== null || !config.trainingEnabled}
            onClick={() =>
              void act("run", async () => {
                const res = await runAdminAgentTraining({ data: { idToken: await token() } });
                setData(res.overview);
                if (res.job.status === "completed")
                  toast.success(`Training complete — ${res.job.knowledgeAdded} knowledge entries added.`);
                else toast.error(res.job.error || "Training failed.");
              })
            }
          >
            {busy === "run" ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            Run training job
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.jobs.length === 0 && (
            <p className="text-sm text-muted-foreground">No training job has been run yet.</p>
          )}
          {data.jobs.map((job) => (
            <div
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 p-3 text-xs"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant={job.status === "completed" ? "default" : "secondary"}>
                    {job.status}
                  </Badge>
                  <span className="font-mono">{job.id}</span>
                </div>
                <p className="text-muted-foreground">
                  {job.samplesSeen} seen · {job.samplesAccepted} accepted · {job.samplesRejected}{" "}
                  filtered · {job.knowledgeAdded} entries ·{" "}
                  {job.evalBefore !== null && job.evalAfter !== null
                    ? `eval ${job.evalBefore}% → ${job.evalAfter}%`
                    : "no evaluation"}
                </p>
                {job.error && <p className="text-destructive">{job.error}</p>}
              </div>
              <span className="text-muted-foreground">
                {job.startedAt ? new Date(job.startedAt).toLocaleString() : ""}
                {job.durationMs ? ` · ${(job.durationMs / 1000).toFixed(1)}s` : ""}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="panel">
        <CardHeader>
          <CardTitle className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
            Evaluate the agent
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask the agent something to verify its behaviour and knowledge…"
            className="min-h-24"
          />
          <Button
            size="sm"
            variant="silver"
            disabled={busy !== null || !prompt.trim()}
            onClick={() =>
              void act("test", async () => {
                setReply(null);
                const res = await testAdminAgent({
                  data: { idToken: await token(), prompt: prompt.trim() },
                });
                setReply(res);
              })
            }
          >
            {busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />}
            Run test
          </Button>
          {reply && (
            <div className="space-y-2 rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">
                {reply.modelTier} · {(reply.ms / 1000).toFixed(1)}s
              </p>
              <p className="text-sm whitespace-pre-wrap">{reply.reply}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: typeof Brain;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <Card className="panel flex items-start gap-4 p-4">
      <div className="rounded bg-white/5 p-2">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <div>
        <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">{label}</p>
        <p className="text-xl font-bold">{value}</p>
        {sub && <p className="text-[10px] text-muted-foreground">{sub}</p>}
      </div>
    </Card>
  );
}
