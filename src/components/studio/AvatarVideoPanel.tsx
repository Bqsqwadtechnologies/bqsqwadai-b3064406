import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus, Sparkles, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCredits } from "@/lib/credits-context";
import { heygenCheck, heygenStart, heygenStudio } from "@/lib/heygen.functions";
import {
  HEYGEN_ASPECT_LABEL,
  HEYGEN_MAX_SCENES,
  HEYGEN_QUALITIES,
  HEYGEN_QUALITY_LABEL,
  estimateScriptSeconds,
  heygenCreditCost,
  type HeygenAspect,
  type HeygenQuality,
} from "@/lib/heygen-catalog";
import { errorMessage, idToken, type Generation } from "@/components/studio/studio-shared";
import { StudioConfirmDialog } from "@/components/studio/StudioConfirmDialog";

type StudioConfig = Awaited<ReturnType<typeof heygenStudio>>;
type StudioType = StudioConfig["types"][number];
type Scene = { script: string; avatarId: string; voiceId: string };

/**
 * Avatar & presenter video generation.
 *
 * Every price shown here comes from the server's rate table; the render itself
 * is validated, priced and billed server-side, so nothing in this component can
 * change what a video costs.
 */
export function AvatarVideoPanel({ onGenerated }: { onGenerated: (record: Generation) => void }) {
  const { total: creditTotal, refresh: refreshCredits, ensureCredits, openUpgrade } = useCredits();
  const [config, setConfig] = useState<StudioConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [typeId, setTypeId] = useState("");
  const [quality, setQuality] = useState<HeygenQuality>("1080p");
  const [aspect, setAspect] = useState<HeygenAspect>("16:9");
  const [text, setText] = useState("");
  const [avatarId, setAvatarId] = useState("");
  const [voiceId, setVoiceId] = useState("");
  const [seconds, setSeconds] = useState(10);
  const [scenes, setScenes] = useState<Scene[]>([{ script: "", avatarId: "", voiceId: "" }]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [phase, setPhase] = useState<"ready" | "processing" | "completed" | "failed">("ready");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await heygenStudio({ data: { idToken: await idToken() } });
        if (!alive) return;
        setConfig(res);
        const first = res.types[0];
        if (first) {
          setTypeId(first.id);
          if (!first.qualities.includes("1080p")) setQuality(first.qualities[0] as HeygenQuality);
          if (!first.aspects.includes("16:9")) setAspect(first.aspects[0] as HeygenAspect);
        }
        const avatar = res.avatars[0];
        if (avatar) setAvatarId(avatar.id);
      } catch (error) {
        if (alive) toast.error(errorMessage(error));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, []);

  const type: StudioType | undefined = useMemo(
    () => config?.types.find((t) => t.id === typeId) ?? config?.types[0],
    [config, typeId],
  );

  const rates = config?.rates;
  const effectiveQuality: HeygenQuality = useMemo(() => {
    if (!type) return quality;
    if (type.qualities.includes(quality)) return quality;
    return (type.qualities[type.qualities.length - 1] ?? "standard") as HeygenQuality;
  }, [type, quality]);

  // 2K has no native render resolution, so it renders (and bills) at 1080p.
  const billedQuality: HeygenQuality =
    effectiveQuality === "2k" ? ("1080p" as HeygenQuality) : effectiveQuality;
  const rate = rates?.[billedQuality] ?? 0;

  const sceneList = useMemo(
    () => scenes.filter((scene) => scene.script.trim().length > 1),
    [scenes],
  );

  // A requested length is delivered by writing enough spoken script for it, so
  // the estimate is the longer of what is written and what was asked for.
  const writtenSeconds =
    type?.mode === "scenes"
      ? sceneList.reduce((sum, scene) => sum + estimateScriptSeconds(scene.script), 0)
      : estimateScriptSeconds(text);
  const estimatedSeconds =
    type?.mode === "script" || type?.mode === "scenes"
      ? Math.min(type.maxSeconds, Math.max(3, writtenSeconds, seconds))
      : Math.min(type?.maxSeconds ?? 15, Math.max(4, seconds));
  const cost = rate > 0 ? heygenCreditCost(rate, estimatedSeconds) : 0;

  const avatarPool = config?.avatars ?? [];

  /** Exactly why the render cannot start yet — shown to the user, never hidden. */
  const blocker = useMemo(() => {
    if (!type) return "The avatar studio is still loading.";
    if (type.mode === "scenes") {
      if (sceneList.length === 0) return "Write a script for at least one scene.";
    } else if (text.trim().length < 3) {
      return type.mode === "script"
        ? "Write the script your presenter should say."
        : "Describe the video you want.";
    }
    if (type.needsAvatar && avatarId.trim().length <= 4) return "Choose a presenter to continue.";
    if (cost > 0 && creditTotal !== null && creditTotal < cost) {
      return `You need about ${cost} credits for this video and have ${creditTotal}.`;
    }
    return null;
  }, [type, text, sceneList, avatarId, cost, creditTotal]);

  const canSubmit = !busy && blocker === null;

  const finish = useCallback(
    async (record: Generation) => {
      onGenerated(record);
      setBusy(false);
      setStatus("");
      setPhase("completed");
      await refreshCredits();
      toast.success("Your avatar video is ready.");
    },
    [onGenerated, refreshCredits],
  );

  const fail = useCallback((error: unknown) => {
    setBusy(false);
    setStatus("");
    setPhase("failed");
    toast.error(errorMessage(error));
  }, []);

  const poll = useCallback(
    async (jobId: string, attempt: number) => {
      try {
        const res = await heygenCheck({ data: { idToken: await idToken(), jobId } });
        if (res.status === "ready") {
          await finish(res.record as unknown as Generation);
          return;
        }
        if (res.status === "failed") {
          await refreshCredits();
          fail(new Error(res.message));
          return;
        }
        if (attempt > 180) {
          fail(new Error("This render is taking unusually long. Check your library in a few minutes."));
          return;
        }
        setStatus(`${res.phase} — ${res.progress}% · ${attempt * 5}s elapsed`);
        pollTimer.current = setTimeout(() => void poll(jobId, attempt + 1), 5000);
      } catch (error) {
        fail(error);
      }
    },
    [fail, finish, refreshCredits],
  );

  const submit = async () => {
    if (!type) return;
    setBusy(true);
    setPhase("processing");
    setStatus("Preparing your render…");
    try {
      const res = await heygenStart({
        data: {
          idToken: await idToken(),
          typeId: type.id,
          quality: effectiveQuality,
          aspect,
          text: type.mode === "scenes" ? (sceneList[0]?.script ?? text) : text,
          avatarIds: avatarId ? [avatarId] : [],
          voiceId: voiceId || null,
          seconds: estimatedSeconds,
          ...(type.mode === "scenes"
            ? {
                scenes: sceneList.map((scene) => ({
                  script: scene.script.trim(),
                  avatarId: scene.avatarId || avatarId || null,
                  voiceId: scene.voiceId || voiceId || null,
                })),
              }
            : {}),
          requestId: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        },
      });
      await refreshCredits();
      setConfirmOpen(false);
      if (res.notice) toast.info(res.notice);
      setStatus("Queued — 10%");
      pollTimer.current = setTimeout(() => void poll(res.jobId, 1), 5000);
    } catch (error) {
      setConfirmOpen(false);
      fail(error);
    }
  };

  if (loading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading the avatar studio…
      </p>
    );
  }

  if (!config?.configured || !type) {
    return (
      <p className="rounded-lg border border-border/60 bg-card/40 px-3 py-3 text-sm text-muted-foreground">
        Avatar video generation is not available right now. Please try again later or contact support.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label>Video type</Label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {config.types.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTypeId(item.id);
                if (!item.qualities.includes(quality)) {
                  setQuality((item.qualities[item.qualities.length - 1] ?? "standard") as HeygenQuality);
                }
                if (!item.aspects.includes(aspect)) setAspect(item.aspects[0] as HeygenAspect);
              }}
              className={`rounded-lg border p-3 text-left text-sm transition ${
                type.id === item.id
                  ? "border-neon/60 bg-neon/10"
                  : "border-border/60 hover:border-neon/40"
              }`}
            >
              <span className="block font-medium">{item.label}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{item.blurb}</span>
            </button>
          ))}
        </div>
        {type.limitation && <p className="text-xs text-amber-300/80">{type.limitation}</p>}
      </div>

      {type.mode === "scenes" ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>Scenes — assembled into one finished video</Label>
            <span className="text-xs text-muted-foreground">
              {scenes.length}/{HEYGEN_MAX_SCENES}
            </span>
          </div>
          {scenes.map((scene, index) => (
            <div key={index} className="space-y-2 rounded-lg border border-border/60 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Scene {index + 1}</span>
                {scenes.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setScenes((list) => list.filter((_, i) => i !== index))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
              <Textarea
                rows={3}
                maxLength={2000}
                value={scene.script}
                onChange={(e) =>
                  setScenes((list) =>
                    list.map((item, i) => (i === index ? { ...item, script: e.target.value } : item)),
                  )
                }
                placeholder={
                  index === 0
                    ? "Scene 1 — Meet BQ Sqwad AI, the AI that grows with you."
                    : "What this scene says out loud."
                }
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={scene.avatarId}
                  onChange={(e) =>
                    setScenes((list) =>
                      list.map((item, i) =>
                        i === index ? { ...item, avatarId: e.target.value } : item,
                      ),
                    )
                  }
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-sm"
                >
                  <option value="">Same presenter as above</option>
                  {avatarPool.slice(0, 40).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <select
                  value={scene.voiceId}
                  onChange={(e) =>
                    setScenes((list) =>
                      list.map((item, i) =>
                        i === index ? { ...item, voiceId: e.target.value } : item,
                      ),
                    )
                  }
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-sm"
                >
                  <option value="">Same voice as above</option>
                  {config.voices.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.name}
                      {voice.gender ? ` · ${voice.gender}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-muted-foreground">
                Spoken length: {estimateScriptSeconds(scene.script) || 0}s
              </p>
            </div>
          ))}
          {scenes.length < HEYGEN_MAX_SCENES && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setScenes((list) => [...list, { script: "", avatarId: "", voiceId: "" }])
              }
            >
              <Plus className="mr-2 size-4" /> Add scene
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="heygen-text">
            {type.mode === "script"
              ? "Script — exactly what the avatar says"
              : type.mode === "agent"
                ? "Describe the video you want"
                : "Scene prompt"}
          </Label>
          <Textarea
            id="heygen-text"
            rows={5}
            maxLength={type.maxInput}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              type.mode === "script"
                ? "Hi, I'm your BQ Sqwad AI guide. Here are three ways we can grow your business this month…"
                : "A confident presenter walking through a bright studio, gesturing at a product hologram."
            }
          />
          {type.mode === "script" && (
            <p className="text-xs text-muted-foreground">
              Spoken length of your script: {Math.max(0, writtenSeconds)}s. Pick a target length below
              and BQ Sqwad AI writes enough script to reach it — you are billed for the finished
              video's real duration.
            </p>
          )}
        </div>
      )}

      {type.needsAvatar && (
        <div className="space-y-2">
          <Label>Avatar</Label>
          {avatarPool.length === 0 && (
            <input
              value={avatarId}
              onChange={(e) => setAvatarId(e.target.value)}
              placeholder="Paste a presenter ID"
              className="w-full rounded-lg border border-border/60 bg-background px-3 py-2 text-sm"
            />
          )}
          <div className="flex gap-3 overflow-x-auto pb-2">
            {avatarPool.slice(0, 24).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setAvatarId(item.id);
                  if (!voiceId && item.defaultVoiceId) setVoiceId(item.defaultVoiceId);
                }}
                className={`shrink-0 rounded-lg border p-1 text-center transition ${
                  avatarId === item.id
                    ? "border-neon/70 bg-neon/10"
                    : "border-border/60 hover:border-neon/40"
                }`}
              >
                {item.previewImage ? (
                  <img
                    src={item.previewImage}
                    alt={item.name}
                    loading="lazy"
                    className="h-20 w-28 rounded object-cover"
                  />
                ) : (
                  <span className="flex h-20 w-28 items-center justify-center rounded bg-muted">
                    <UserRound className="size-6" />
                  </span>
                )}
                <span className="mt-1 block max-w-28 truncate text-[11px]">{item.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {type.needsVoice && type.mode !== "scenes" && config.voices.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="heygen-voice">Voice</Label>
          <select
            id="heygen-voice"
            value={voiceId}
            onChange={(e) => setVoiceId(e.target.value)}
            className="w-full rounded-lg border border-border/60 bg-background px-3 py-2 text-sm"
          >
            <option value="">Avatar's default voice</option>
            {config.voices.map((voice) => (
              <option key={voice.id} value={voice.id}>
                {voice.name}
                {voice.gender ? ` · ${voice.gender}` : ""}
                {voice.language ? ` · ${voice.language}` : ""}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            Speech is always included — pick a male or female voice above.
          </p>
        </div>
      )}

      <div className="space-y-2">
        <Label>{type.mode === "prompt" || type.mode === "agent" ? "Length" : "Target length"}</Label>
        <div className="flex flex-wrap gap-2">
          {[5, 10, 15, 20, 30, 45, 60]
            .filter((value) => value <= type.maxSeconds)
            .map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setSeconds(value)}
                className={`rounded-lg border px-3 py-2 text-sm transition ${
                  seconds === value
                    ? "border-neon/60 bg-neon/10"
                    : "border-border/60 hover:border-neon/40"
                }`}
              >
                {value}s
              </button>
            ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Planned length: {estimatedSeconds}s. The real duration of the finished video is shown when
          it is ready, and that is what you are billed for.
        </p>
      </div>

      <div className="space-y-2">
        <Label>Aspect ratio</Label>
        <div className="flex flex-wrap gap-2">
          {type.aspects.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setAspect(value as HeygenAspect)}
              className={`rounded-lg border px-3 py-2 text-sm transition ${
                aspect === value ? "border-neon/60 bg-neon/10" : "border-border/60 hover:border-neon/40"
              }`}
            >
              {HEYGEN_ASPECT_LABEL[value as HeygenAspect]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label>BQ quality tier</Label>
        <div className="flex flex-wrap gap-2">
          {HEYGEN_QUALITIES.map((tier) => {
            const supported = type.qualities.includes(tier);
            return (
              <button
                key={tier}
                type="button"
                disabled={!supported}
                onClick={() => setQuality(tier)}
                title={supported ? undefined : `Not supported by ${type.label}`}
                className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                  !supported
                    ? "cursor-not-allowed border-border/40 text-muted-foreground/50"
                    : effectiveQuality === tier
                      ? "border-neon/60 bg-neon/10"
                      : "border-border/60 hover:border-neon/40"
                }`}
              >
                <span className="block font-medium">{HEYGEN_QUALITY_LABEL[tier]}</span>
                <span className="block text-xs text-muted-foreground">
                  {config.rates[tier]} credits/second
                </span>
              </button>
            );
          })}
        </div>
        {effectiveQuality === "2k" && (
          <p className="text-xs text-amber-300/80">
            2K has no native tier on this provider — the render is delivered in 1080P and billed at the
            1080P rate.
          </p>
        )}
        <p className="text-sm">
          Estimated cost: <span className="font-semibold text-neon">{cost} credits</span>{" "}
          <span className="text-xs text-muted-foreground">
            ({estimatedSeconds}s × {rate} credits/second)
          </span>
        </p>
        {creditTotal !== null && (
          <p className="text-xs text-muted-foreground">
            Your balance: <span className="text-foreground">{creditTotal} credits</span>
          </p>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        Renders usually finish in 1–3 minutes. Credits are reserved when the render starts and settled
        against the finished video — failed renders are refunded in full.
      </p>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            disabled={!canSubmit}
            onClick={() => {
              if (!ensureCredits(cost)) return;
              setConfirmOpen(true);
            }}
          >
            {busy ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Sparkles className="mr-2 size-4" />
            )}
            Generate avatar video
          </Button>
          <span
            className={`rounded-full border px-3 py-1 text-xs ${
              phase === "processing"
                ? "border-neon/50 text-neon"
                : phase === "completed"
                  ? "border-emerald-400/50 text-emerald-300"
                  : phase === "failed"
                    ? "border-destructive/50 text-destructive"
                    : "border-border/60 text-muted-foreground"
            }`}
          >
            {phase === "processing"
              ? "Processing"
              : phase === "completed"
                ? "Completed"
                : phase === "failed"
                  ? "Failed"
                  : canSubmit
                    ? "Ready"
                    : "Not ready"}
          </span>
        </div>
        {!busy && blocker && <p className="text-xs text-amber-300/80">{blocker}</p>}
      </div>

      {busy && status && (
        <div className="flex items-center gap-2 rounded-lg border border-neon/30 bg-neon/5 px-3 py-2 text-sm">
          <Loader2 className="size-4 animate-spin text-neon" />
          {status}
        </div>
      )}

      <StudioConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => !busy && setConfirmOpen(open)}
        title={type.label}
        quality={`${HEYGEN_QUALITY_LABEL[billedQuality]} · ${HEYGEN_ASPECT_LABEL[aspect]}`}
        duration={`${estimatedSeconds}s (estimated)`}
        cost={cost}
        balance={creditTotal}
        busy={busy}
        onConfirm={() => {
          if (creditTotal !== null && creditTotal < cost) {
            setConfirmOpen(false);
            openUpgrade(`You need about ${cost} credits for this video.`);
            return;
          }
          void submit();
        }}
      />
    </div>
  );
}
