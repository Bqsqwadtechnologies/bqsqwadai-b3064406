import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2, Mic, Square, Upload, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getFirebaseAuth } from "@/lib/firebase";
import { cancelSpeech, speakText } from "@/lib/speech";
import { VoiceSelect } from "@/components/voice/VoicePicker";
import { defaultVoiceForLang } from "@/lib/voices";
import { TRANSLATE_LANGUAGES, transcribeAudio, translateText } from "@/lib/translate.functions";

type Translation = { code: string; label: string; voice: string; text: string };

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("You are signed out.");
  return current.getIdToken();
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read that audio file."));
    reader.readAsDataURL(file);
  });
}

function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function AudioTranslator() {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState<"transcribe" | "translate" | null>(null);
  const [transcript, setTranscript] = useState("");
  const [targets, setTargets] = useState<string[]>(["fr", "es"]);
  // "auto" picks the voice that sounds most native in each target language.
  const [voiceId, setVoiceId] = useState("auto");
  const [translations, setTranslations] = useState<Translation[]>([]);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => () => cancelSpeech(), []);

  const runTranscription = useCallback(async (blob: Blob, fileName?: string) => {
    setBusy("transcribe");
    setTranslations([]);
    try {
      const audioDataUrl = await fileToDataUrl(blob);
      const token = await idToken();
      const { text } = await transcribeAudio({ data: { idToken: token, audioDataUrl, fileName } });
      setTranscript(text);
      toast.success("Audio transcribed.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Transcription failed.");
    } finally {
      setBusy(null);
    }
  }, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        setClipUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
        void runTranscription(blob, "recording.webm");
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
    } catch {
      toast.error("Microphone access is needed to record audio.");
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecording(false);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("audio/") && !file.type.startsWith("video/")) {
      toast.error("Please choose an audio or video file.");
      return;
    }
    setClipUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    await runTranscription(file, file.name);
  };

  const translate = async () => {
    const text = transcript.trim();
    if (!text) {
      toast.error("Record, upload or type something to translate first.");
      return;
    }
    if (targets.length === 0) {
      toast.error("Choose at least one language.");
      return;
    }
    setBusy("translate");
    try {
      const token = await idToken();
      const { translations: result } = await translateText({
        data: { idToken: token, text, targets },
      });
      setTranslations(result as Translation[]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Translation failed.");
    } finally {
      setBusy(null);
    }
  };

  const toggleTarget = (code: string) =>
    setTargets((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code].slice(0, 6),
    );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <section className="panel space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:flex sm:justify-between">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">1. Capture the audio</h2>
            <p className="text-xs text-muted-foreground">
              Record straight from your microphone or upload an existing clip.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            {recording ? (
              <Button variant="destructive" onClick={stopRecording}>
                <Square className="mr-2 size-4" /> Stop
              </Button>
            ) : (
              <Button variant="hero" onClick={() => void startRecording()} disabled={busy !== null}>
                <Mic className="mr-2 size-4" /> Record
              </Button>
            )}
            <Button variant="outline" asChild>
              <label className="cursor-pointer">
                <Upload className="mr-2 size-4" /> Upload
                <input
                  type="file"
                  accept="audio/*,video/*"
                  className="hidden"
                  onChange={(e) => void onFile(e.target.files?.[0])}
                />
              </label>
            </Button>
          </div>
        </div>
        {recording && (
          <p className="flex items-center gap-2 text-sm text-neon">
            <span className="size-2 animate-pulse rounded-full bg-neon" /> Listening — speak
            naturally, then press Stop.
          </p>
        )}
        {clipUrl && <audio controls src={clipUrl} className="w-full" />}
      </section>

      <section className="panel space-y-3 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">2. Transcript</h2>
        <Textarea
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder={
            busy === "transcribe" ? "Transcribing your audio..." : "Your transcript appears here."
          }
          rows={5}
          aria-label="Transcript"
        />
        <div className="flex flex-wrap gap-2">
          {TRANSLATE_LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => toggleTarget(lang.code)}
              aria-pressed={targets.includes(lang.code)}
              className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                targets.includes(lang.code)
                  ? "border-neon/60 bg-neon/15 text-neon"
                  : "border-border/60 text-muted-foreground hover:bg-secondary/60"
              }`}
            >
              {lang.label}
            </button>
          ))}
        </div>
        <Button variant="hero" onClick={() => void translate()} disabled={busy !== null}>
          {busy === "translate" ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            <Volume2 className="mr-2 size-4" />
          )}
          Translate
        </Button>
      </section>

      {translations.length > 0 && (
        <section className="panel space-y-3 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">3. Translations</h2>
          <VoiceSelect
            value={voiceId}
            onChange={setVoiceId}
            label="Playback voice"
            extraOptions={[{ id: "auto", name: "Auto — match each language", blurb: "" }]}
            className="max-w-sm"
          />
          {translations.map((item) => (
            <article key={item.code} className="rounded-xl border border-border/60 p-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <p className="truncate text-sm font-medium">{item.label}</p>
                <div className="flex shrink-0 gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Play ${item.label} translation`}
                    onClick={() =>
                      void speakText(item.text, {
                        lang: item.voice,
                        voiceId:
                          voiceId === "auto" ? defaultVoiceForLang(item.voice).id : voiceId,
                      })
                    }
                  >
                    <Volume2 className="size-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Download ${item.label} translation`}
                    onClick={() => downloadText(`translation-${item.code}.txt`, item.text)}
                  >
                    <Download className="size-4" />
                  </Button>
                </div>
              </div>
              <p className="mt-2 text-sm text-silver">{item.text || "No translation returned."}</p>
            </article>
          ))}
          <Button
            variant="outline"
            onClick={() =>
              downloadText(
                "translations.txt",
                [
                  `ORIGINAL:\n${transcript}`,
                  ...translations.map((t) => `${t.label}:\n${t.text}`),
                ].join("\n\n"),
              )
            }
          >
            <Download className="mr-2 size-4" /> Download all
          </Button>
          <p className="text-[11px] text-muted-foreground">
            Playback uses your device voice, so translated speech works offline and nothing is
            stored on our servers.
          </p>
        </section>
      )}
    </div>
  );
}
