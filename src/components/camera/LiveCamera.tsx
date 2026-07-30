import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Eye,
  Loader2,
  MapPin,
  RefreshCw,
  ScanText,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { analyzeCameraFrame } from "@/lib/vision.functions";

type Mode = "describe" | "read" | "identify" | "navigate" | "ask";

const MODES: Array<{ id: Mode; label: string; icon: typeof Eye }> = [
  { id: "describe", label: "Describe scene", icon: Eye },
  { id: "read", label: "Read text", icon: ScanText },
  { id: "identify", label: "Identify object", icon: Sparkles },
  { id: "navigate", label: "Guide me", icon: MapPin },
];

export function LiveCamera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [question, setQuestion] = useState("");
  const [speak, setSpeak] = useState(true);
  const [credits, setCredits] = useState<number | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = useCallback(
    async (mode: "user" | "environment") => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        toast.error("This browser does not support camera access.");
        return;
      }
      setStarting(true);
      try {
        streamRef.current?.getTracks().forEach((track) => track.stop());
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setFacing(mode);
        setActive(true);
      } catch (error) {
        const name = error instanceof DOMException ? error.name : "";
        toast.error(
          name === "NotAllowedError"
            ? "Camera permission was blocked. Allow camera access in your browser settings to use the live assistant."
            : "Could not start the camera on this device.",
        );
      } finally {
        setStarting(false);
      }
    },
    [],
  );

  const captureFrame = (): string | null => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return null;
    const width = Math.min(video.videoWidth, 1024);
    const scale = width / video.videoWidth;
    canvas.width = width;
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.75);
  };

  const say = (text: string) => {
    if (!speak || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    window.speechSynthesis.speak(utterance);
  };

  const analyse = async (mode: Mode) => {
    if (!active) {
      toast.error("Start the camera first.");
      return;
    }
    const imageDataUrl = captureFrame();
    if (!imageDataUrl) {
      toast.error("Could not capture a frame. Give the camera a moment and try again.");
      return;
    }
    const current = getFirebaseAuth().currentUser;
    if (!current) {
      toast.error("You are signed out.");
      return;
    }
    setBusy(true);
    setAnswer("");
    try {
      const idToken = await current.getIdToken();
      const result = await analyzeCameraFrame({
        data: {
          idToken,
          imageDataUrl,
          mode,
          question: mode === "ask" ? question.trim() : undefined,
        },
      });
      setAnswer(result.text);
      setCredits(result.credits);
      say(result.text);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The camera assistant failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div className="panel overflow-hidden p-0">
        <div className="relative aspect-video w-full bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${active ? "" : "opacity-30"}`}
          />
          {!active && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
              <Camera className="size-8 text-neon" />
              <p className="max-w-xs text-xs text-muted-foreground">
                Your camera stays on your device. Single frames are sent securely to BQ Sqwad AI
                only when you ask for an answer.
              </p>
            </div>
          )}
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-sm">
              <Loader2 className="size-6 animate-spin text-neon" />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 p-3">
          {active ? (
            <Button variant="silver" size="sm" onClick={stopCamera}>
              <CameraOff className="mr-2 size-4" />
              Stop camera
            </Button>
          ) : (
            <Button
              variant="hero"
              size="sm"
              onClick={() => void startCamera(facing)}
              disabled={starting}
            >
              {starting ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Camera className="mr-2 size-4" />
              )}
              Start camera
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void startCamera(facing === "user" ? "environment" : "user")}
            disabled={!active || starting}
          >
            <RefreshCw className="mr-2 size-4" />
            Switch camera
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSpeak((v) => !v)}>
            {speak ? <Volume2 className="mr-2 size-4" /> : <VolumeX className="mr-2 size-4" />}
            {speak ? "Voice on" : "Voice off"}
          </Button>
          {credits !== null && (
            <span className="ml-auto text-xs text-muted-foreground">{credits} credits left</span>
          )}
        </div>
      </div>

      <div className="space-y-4">
        <div className="panel p-4">
          <h2 className="mb-3 text-sm font-semibold">What should I look for?</h2>
          <div className="grid grid-cols-2 gap-2">
            {MODES.map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                variant="silver"
                size="sm"
                disabled={busy || !active}
                onClick={() => void analyse(id)}
              >
                <Icon className="mr-2 size-4" />
                {label}
              </Button>
            ))}
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!question.trim()) return;
              void analyse("ask");
            }}
          >
            <Input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask about what the camera sees..."
              aria-label="Ask about what the camera sees"
            />
            <Button type="submit" variant="hero" size="sm" disabled={busy || !active}>
              Ask
            </Button>
          </form>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Free plan: 1 credit per look. Premium plans include unlimited Live Camera.
          </p>
        </div>

        <div className="panel min-h-[160px] p-4">
          <h2 className="mb-2 text-sm font-semibold">AI response</h2>
          {busy ? (
            <p className="text-sm text-muted-foreground">Looking...</p>
          ) : answer ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{answer}</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Start the camera, then choose an action or ask a question.
            </p>
          )}
        </div>
      </div>

      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}