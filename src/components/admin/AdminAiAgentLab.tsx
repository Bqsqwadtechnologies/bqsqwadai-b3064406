/**
 * BQ Sqwad AI Agent — Admin Lab (admin-only).
 *
 * Layout: TOP = "Ask BQ Sqwad AI Agent" chat/testing (text, image, memory,
 * video generation, retrieval verification). BELOW = status, controls,
 * material ingestion, database-backed training history, jobs and versions.
 *
 * Every action calls a server function that re-verifies the administrator; no
 * provider credential ever reaches the browser. Training improves this
 * platform's own retrieval layer — it never fine-tunes a foundation model.
 */
import { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Activity,
  AlertTriangle,
  Brain,
  Database,
  FlaskConical,
  Globe,
  History,
  Loader2,
  Play,
  ShieldCheck,
  Upload,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  exportAdminAgentDiagnostics,
  getAdminAgentLab,
  ingestAdminAgentMaterial,
  pollAdminAgentVideo,
  rollbackAdminAgentVersion,
  runAdminAgentTraining,
  saveAdminAgentMemory,
  setAdminAgentActive,
  setAdminAgentTraining,
  startAdminAgentVideo,
  testAdminAgent,
  verifyAdminAgentRetrieval,
} from "@/lib/agent-lab.functions";

type Overview = Awaited<ReturnType<typeof getAdminAgentLab>>;
type Answer = Awaited<ReturnType<typeof testAdminAgent>>;
type VideoJob = Awaited<ReturnType<typeof startAdminAgentVideo>>;
type Verification = Awaited<ReturnType<typeof verifyAdminAgentRetrieval>>;
type Diagnostics = Awaited<ReturnType<typeof exportAdminAgentDiagnostics>>;

/** Saves a generated report to the admin's device. */
function download(name: string, body: string, mime: string) {
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** A partner-readable report built from the same server export. */
function markdownReport(report: Diagnostics): string {
  const lines: string[] = [
    `# BQ Sqwad AI Agent — training report`,
    ``,
    `Generated: ${report.generatedAt}`,
    `Agent runtime: ${report.agent.runtime} · knowledge chunks: ${report.agent.knowledgeChunks} · deployed version: v${report.agent.version}`,
    `Consented samples available: ${report.consentedSamplesAvailable}`,
    ``,
    `## Active alerts`,
    report.alerts.length
      ? report.alerts.map((a) => `- **${a.severity}** — ${a.title}: ${a.detail}`).join("\n")
      : `- none`,
    ``,
    `## Training jobs`,
    `| Job | Status | Samples seen | Processed | Filtered out | Knowledge added | Eval before | Eval after | Outcome | Error |`,
    `| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
    ...report.jobs.map(
      (j) =>
        `| ${j.jobId} | ${j.status} | ${j.datasetItemsSeen} | ${j.datasetItemsProcessed} | ${j.privacyFilterRejected} | ${j.knowledgeEntriesAdded} | ${j.evaluation.before ?? "–"}% | ${j.evaluation.after ?? "–"}% | ${j.evaluation.outcome} | ${j.error || "–"} |`,
    ),
    ``,
    `## Agent versions`,
    ...report.versions.map(
      (v) =>
        `- v${v.version} — ${v.status} — eval ${v.evalScore ?? "–"}% (was ${v.evalBefore ?? "–"}%) — ${v.knowledgeCount} entries — ${v.note}`,
    ),
    ``,
    `## Ingested material`,
    ...report.materials.map((m) => `- ${m.createdAt} · ${m.kind} · ${m.title} → ${m.route}`),
  ];
  return lines.join("\n");
}


export function AdminAiAgentLab() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [allowWeb, setAllowWeb] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [turns, setTurns] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const [reply, setReply] = useState<Answer | null>(null);
  const [video, setVideo] = useState<VideoJob | null>(null);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [materialTitle, setMaterialTitle] = useState("");
  const [materialText, setMaterialText] = useState("");
  const [memoryTitle, setMemoryTitle] = useState("");
  const [memoryText, setMemoryText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);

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

  // Poll a running video job until it is ready or fails — real provider state.
  useEffect(() => {
    if (!video || video.status === "ready" || video.status === "failed") return;
    let stop = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const next = await pollAdminAgentVideo({ data: { idToken: await token(), id: video.id } });
          if (!stop) setVideo(next);
        } catch (err) {
          if (!stop)
            setVideo({
              ...video,
              status: "failed",
              error: err instanceof Error ? err.message : "Video generation failed.",
            });
        }
      })();
    }, 7000);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [video]);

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

  const { config, lastJob, diagnostics } = data;

  return (
    <div className="space-y-6">
      {/* ================= TOP: Ask BQ Sqwad AI Agent ================= */}
      <Card className="panel border-primary/30 bg-primary/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Brain className="size-5 text-primary" />
            Ask BQ Sqwad AI Agent
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Admin-only. Ask questions, give instructions, attach an image, test memory across turns,
            generate video and verify retrieval. The Agent answers strictly from its approved
            knowledge and never invents requirements.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          {turns.length > 0 && (
            <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-border/60 p-3">
              {turns.map((turn, index) => (
                <div
                  key={`${turn.role}-${index}`}
                  className={
                    turn.role === "user"
                      ? "rounded-lg bg-white/5 p-2 text-sm"
                      : "rounded-lg border border-border/60 p-2 text-sm"
                  }
                >
                  <p className="mb-1 text-[10px] font-bold tracking-widest text-muted-foreground uppercase">
                    {turn.role === "user" ? "Admin" : "BQ Sqwad AI Agent"}
                  </p>
                  <p className="whitespace-pre-wrap">{turn.content}</p>
                </div>
              ))}
            </div>
          )}

          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask the Agent anything, or give it an instruction to follow exactly…"
            className="min-h-24 w-full"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              variant="hero"
              disabled={busy !== null || !prompt.trim()}
              onClick={() =>
                void act("test", async () => {
                  const question = prompt.trim();
                  setReply(null);
                  const res = await testAdminAgent({
                    data: {
                      idToken: await token(),
                      prompt: question,
                      allowWeb,
                      history: turns.slice(-8),
                      ...(imageDataUrl ? { imageDataUrl } : {}),
                    },
                  });
                  setReply(res);
                  setTurns((prev) => [
                    ...prev,
                    { role: "user", content: question },
                    { role: "assistant", content: res.reply },
                  ]);
                  setPrompt("");
                  setImageDataUrl(null);
                })
              }
            >
              {busy === "test" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FlaskConical className="size-4" />
              )}
              Ask the Agent
            </Button>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch checked={allowWeb} onCheckedChange={setAllowWeb} />
              <Globe className="size-3.5" /> Allow web search (internet required)
            </label>
            <input
              ref={imageRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const fr = new FileReader();
                fr.onload = () => setImageDataUrl(String(fr.result));
                fr.readAsDataURL(file);
              }}
            />
            <Button size="sm" variant="silver" onClick={() => imageRef.current?.click()}>
              <Upload className="size-4" /> {imageDataUrl ? "Image attached" : "Attach image"}
            </Button>
            <Button
              size="sm"
              variant="silver"
              disabled={busy !== null || !prompt.trim() || !data.videoStatus.available}
              title={data.videoStatus.note}
              onClick={() =>
                void act("video", async () => {
                  const job = await startAdminAgentVideo({
                    data: { idToken: await token(), prompt: prompt.trim(), seconds: 8 },
                  });
                  setVideo(job);
                  toast.success("Video generation started.");
                })
              }
            >
              {busy === "video" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Video className="size-4" />
              )}
              Generate video
            </Button>
            <Button
              size="sm"
              variant="silver"
              disabled={busy !== null}
              onClick={() =>
                void act("verify", async () => {
                  const res = await verifyAdminAgentRetrieval({
                    data: { idToken: await token() },
                  });
                  setVerification(res);
                  toast.success(`Verification: ${res.passed}/${res.total} checks passed.`);
                })
              }
            >
              {busy === "verify" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ShieldCheck className="size-4" />
              )}
              Verify retrieval (new conversation)
            </Button>
            {turns.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setTurns([])}>
                Clear memory ({turns.length / 2} turns)
              </Button>
            )}
          </div>

          {reply && (
            <div className="space-y-2 rounded-lg border border-border/60 p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant={reply.source === "agent" ? "default" : "destructive"}>
                  {reply.source === "agent" ? "BQ Sqwad AI Agent" : "Agent unavailable"}
                </Badge>
                <span className="text-muted-foreground">
                  {reply.runtime.label} · {(reply.ms / 1000).toFixed(2)}s · retrieval coverage{" "}
                  {reply.coverage}% · {reply.webUsed ? "web used" : "no web"}
                </span>
              </div>
              {reply.error && <p className="text-xs text-destructive">{reply.error}</p>}
              {reply.used.length > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Retrieved: {reply.used.map((u) => `${u.title} (${u.origin} ${u.score})`).join(" · ")}
                </p>
              )}
              {reply.truth.flagged && (
                <div className="rounded border border-destructive/40 bg-destructive/10 p-2 text-[11px]">
                  <p className="flex items-center gap-1 font-semibold text-destructive">
                    <AlertTriangle className="size-3.5" /> TruthGuard flagged this answer
                  </p>
                  <ul className="mt-1 list-disc pl-4 text-muted-foreground">
                    {reply.truth.signals.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {video && (
            <div className="space-y-2 rounded-lg border border-border/60 p-3 text-xs">
              <p className="flex items-center gap-2 font-semibold">
                <Video className="size-4" /> Agent video · {video.stage || video.status} ·{" "}
                {video.progress}%
              </p>
              {video.error && <p className="text-destructive">{video.error}</p>}
              {video.status === "ready" && video.url && (
                <video src={video.url} controls className="w-full rounded-lg" />
              )}
              {video.status !== "ready" && !video.error && (
                <p className="text-muted-foreground">
                  Rendering on the secure backend. HeyGen is never used for the Agent.
                </p>
              )}
            </div>
          )}
          {!data.videoStatus.available && (
            <p className="text-[11px] text-muted-foreground">{data.videoStatus.note}</p>
          )}

          {verification && (
            <div className="space-y-2 rounded-lg border border-border/60 p-3 text-xs">
              <p className="font-semibold">
                Retrieval verification · {verification.passed}/{verification.total} passed · average
                overlap {verification.score}%
              </p>
              {verification.checks.map((check) => (
                <div key={check.question} className="rounded border border-border/60 p-2">
                  <p className="flex items-center gap-2">
                    <Badge variant={check.passed ? "default" : "destructive"}>
                      {check.passed ? "pass" : "fail"}
                    </Badge>
                    <span className="text-muted-foreground">
                      {check.expectedFrom} · {check.score}% overlap
                    </span>
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{check.answer}</p>
                </div>
              ))}
              {verification.total === 0 && (
                <p className="text-muted-foreground">
                  No approved knowledge exists yet, so there is nothing to verify.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ============ Alerts & shareable diagnostics export ============ */}
      <Card className="panel">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-bold tracking-widest text-muted-foreground uppercase">
            <AlertTriangle className="size-4" /> Alerts & export
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.alerts.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No active alerts. Training failures, latency spikes and a missing Agent runtime appear
              here as soon as the server records them.
            </p>
          )}
          {data.alerts.map((alert) => (
            <div
              key={alert.id}
              className={`rounded-lg border p-3 text-xs ${
                alert.severity === "critical"
                  ? "border-red-500/40 bg-red-500/5 text-red-200"
                  : "border-amber-500/40 bg-amber-500/5 text-amber-200"
              }`}
            >
              <p className="font-semibold">{alert.title}</p>
              <p className="opacity-80">{alert.detail}</p>
            </div>
          ))}

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="silver"
              disabled={busy !== null}
              onClick={() =>
                void act("export-json", async () => {
                  const report = await exportAdminAgentDiagnostics({
                    data: { idToken: await token() },
                  });
                  download(
                    `bq-agent-training-${new Date().toISOString().slice(0, 10)}.json`,
                    JSON.stringify(report, null, 2),
                    "application/json",
                  );
                  toast.success("Diagnostics exported as JSON.");
                })
              }
            >
              Download JSON
            </Button>
            <Button
              size="sm"
              variant="silver"
              disabled={busy !== null}
              onClick={() =>
                void act("export-md", async () => {
                  const report = await exportAdminAgentDiagnostics({
                    data: { idToken: await token() },
                  });
                  download(
                    `bq-agent-training-${new Date().toISOString().slice(0, 10)}.md`,
                    markdownReport(report),
                    "text/markdown",
                  );
                  toast.success("Partner report exported as Markdown.");
                })
              }
            >
              Download partner report
            </Button>
            <Button
              size="sm"
              variant="silver"
              disabled={busy !== null}
              onClick={() =>
                void act("export-copy", async () => {
                  const report = await exportAdminAgentDiagnostics({
                    data: { idToken: await token() },
                  });
                  await navigator.clipboard.writeText(markdownReport(report));
                  toast.success("Report copied to the clipboard.");
                })
              }
            >
              Copy to clipboard
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            The export contains every training job, its evaluation before/after scores, the exact
            failure reason of failed jobs, ingested material and every Agent version. No credential
            or personal data is included.
          </p>
        </CardContent>
      </Card>

      {/* ================= BELOW: status & controls ================= */}
      <Card className="panel">
        <CardHeader>
          <CardTitle className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
            Agent status & controls
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border/60 p-3">
            <div>
              <p className="text-sm font-semibold">
                Agent · {config.active ? "Activated" : "Not activated"}
              </p>
              <p className="text-xs text-muted-foreground">
                Admin-only. Normal users cannot reach the Agent at all. Knowledge version v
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
            Pipeline: approved material / consented data → privacy filter → dataset → Agent
            retrieval layer → evaluation → version → rollback if it regressed. No foundation model
            is fine-tuned, so training changes what the Agent retrieves, not the underlying model.
          </p>
        </CardContent>
      </Card>

      {/* Live diagnostics */}
      <Card className="panel">
        <CardHeader>
          <CardTitle className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
            Agent diagnostics
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-xs sm:grid-cols-2">
          <Diag
            label="Runtime"
            ok={diagnostics.runtime.available}
            value={
              diagnostics.runtime.available
                ? `${diagnostics.runtime.label} · ${diagnostics.runtime.modelId}`
                : (diagnostics.runtime.reason ?? "Unavailable")
            }
          />
          <Diag
            label="Knowledge"
            ok={diagnostics.knowledgeChunks > 0}
            value={`${diagnostics.knowledgeChunks} chunks · ${(diagnostics.knowledgeBytes / 1024).toFixed(1)} KB (${diagnostics.materials} material, ${diagnostics.distilled} distilled, ${diagnostics.memories} memory)`}
          />
          <Diag
            label="Video generation"
            ok={data.videoStatus.available}
            value={data.videoStatus.note}
          />
          <Diag
            label="Web search"
            ok={diagnostics.webSearch.available}
            value={diagnostics.webSearch.note}
          />
          <Diag
            label="Offline runtime"
            ok={diagnostics.offlineRuntime.available}
            value={diagnostics.offlineRuntime.reason}
          />
          <Diag
            label="Job error rate"
            ok={data.errorRate === 0}
            value={`${data.errorRate}% (${data.failedJobs} failed of ${data.jobs.length})`}
          />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Database} label="Eligible samples" value={data.datasetSamples.toLocaleString()} />
        <Stat
          icon={ShieldCheck}
          label="Agent knowledge"
          value={String(data.knowledgeFromAgent)}
          sub={`${data.knowledgeTotal} total entries`}
        />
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
          sub={
            lastJob ? `${lastJob.samplesAccepted} accepted · ${lastJob.samplesRejected} filtered` : ""
          }
        />
      </div>

      {/* Material upload */}
      <Card className="panel">
        <CardHeader>
          <CardTitle className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
            Upload approved training material
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            value={materialTitle}
            onChange={(e) => setMaterialTitle(e.target.value)}
            placeholder="Title (e.g. BQ Sqwad pricing rules)"
          />
          <Textarea
            value={materialText}
            onChange={(e) => setMaterialText(e.target.value)}
            placeholder="Paste approved text, or load a .txt/.md/.csv/.json file below."
            className="min-h-28"
          />
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,.csv,.json,text/plain"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void file.text().then((text) => {
                setMaterialText(text.slice(0, 200_000));
                if (!materialTitle) setMaterialTitle(file.name);
              });
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="silver" onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" /> Load text file
            </Button>
            <Button
              size="sm"
              variant="hero"
              disabled={busy !== null || materialText.trim().length < 10}
              onClick={() =>
                void act("material", async () => {
                  const res = await ingestAdminAgentMaterial({
                    data: {
                      idToken: await token(),
                      title: materialTitle || "Untitled",
                      kind: "document",
                      text: materialText,
                    },
                  });
                  setData(res.overview);
                  setMaterialText("");
                  setMaterialTitle("");
                  if (res.record.route === "rejected") toast.error(res.record.reason);
                  else toast.success(`Stored for ${res.record.route}: ${res.record.reason}`);
                })
              }
            >
              {busy === "material" ? <Loader2 className="size-4 animate-spin" /> : null}
              Validate & ingest
            </Button>
          </div>
          <div className="grid gap-2 border-t border-border/60 pt-3 sm:grid-cols-[1fr_2fr_auto]">
            <Input
              value={memoryTitle}
              onChange={(e) => setMemoryTitle(e.target.value)}
              placeholder="Memory title"
            />
            <Input
              value={memoryText}
              onChange={(e) => setMemoryText(e.target.value)}
              placeholder="Long-term memory note the Agent should retrieve"
            />
            <Button
              size="sm"
              variant="silver"
              disabled={busy !== null || memoryText.trim().length < 4}
              onClick={() =>
                void act("memory", async () => {
                  setData(
                    await saveAdminAgentMemory({
                      data: {
                        idToken: await token(),
                        title: memoryTitle || "Agent memory",
                        content: memoryText,
                      },
                    }),
                  );
                  setMemoryText("");
                  setMemoryTitle("");
                  toast.success("Memory saved.");
                })
              }
            >
              Save memory
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ================= Training history (database-backed) ================= */}
      <Card className="panel">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-sm font-bold tracking-widest text-muted-foreground uppercase">
            <History className="size-4" /> Training history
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
                  toast.success(
                    `Training complete — ${res.job.knowledgeAdded} knowledge entries added.`,
                  );
                else toast.error(res.job.error || "Training failed.");
              })
            }
          >
            {busy === "run" ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            Run training job
          </Button>
        </CardHeader>
        <CardContent>
          {data.activity.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No training or evaluation activity has been recorded yet.
            </p>
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {data.activity.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border/60 p-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          ["failed", "rejected"].includes(entry.status)
                            ? "destructive"
                            : ["completed", "trained", "deployed"].includes(entry.status)
                              ? "default"
                              : "secondary"
                        }
                      >
                        {entry.status}
                      </Badge>
                      <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                        {entry.type}
                      </span>
                      {entry.version > 0 && <span className="font-mono">v{entry.version}</span>}
                    </div>
                    <p className="text-muted-foreground">{entry.source}</p>
                    <p className="text-muted-foreground">
                      {entry.entries} entries · {entry.result}
                    </p>
                  </div>
                  <span className="text-muted-foreground">
                    {entry.at ? new Date(entry.at).toLocaleString() : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Versions */}
      <Card className="panel">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-bold tracking-widest text-muted-foreground uppercase">
            <History className="size-4" /> Agent versions & rollback
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.versions.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No version snapshot exists yet. A snapshot is written whenever a training job is
              evaluated.
            </p>
          )}
          {data.versions.map((v) => (
            <div
              key={v.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 p-3 text-xs"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      v.status === "deployed"
                        ? "default"
                        : v.status === "rejected"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {v.status}
                  </Badge>
                  <span className="font-mono">v{v.version}</span>
                  <span className="text-muted-foreground">
                    {v.knowledgeCount} entries ·{" "}
                    {v.evalScore === null ? "no evaluation" : `eval ${v.evalScore}%`}
                    {v.evalBefore !== null ? ` (was ${v.evalBefore}%)` : ""}
                  </span>
                </div>
                <p className="text-muted-foreground">{v.note}</p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null || v.status === "deployed"}
                onClick={() =>
                  void act(`rb-${v.id}`, async () => {
                    const res = await rollbackAdminAgentVersion({
                      data: { idToken: await token(), versionId: v.id },
                    });
                    setData(res.overview);
                    toast.success(
                      `Rolled back to v${res.result.version} (${res.result.restored} entries).`,
                    );
                  })
                }
              >
                Roll back
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function Diag({ label, ok, value }: { label: string; ok: boolean; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <p className="flex items-center gap-2 font-semibold">
        <span
          className={`inline-block size-2 rounded-full ${ok ? "bg-emerald-500" : "bg-amber-500"}`}
        />
        {label}
      </p>
      <p className="mt-1 text-muted-foreground">{value}</p>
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
