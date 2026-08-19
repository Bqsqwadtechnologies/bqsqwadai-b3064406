/**
 * Full-screen chat surface for the specialised workspaces (Loneliness AI
 * companion, Frontier Lab). It streams from the same `/api/chat` endpoint with
 * a `persona` flag, so the model, safety rules and usage logging stay on the
 * server exactly like the General AI chat.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { toast } from "sonner";
import { Mic, Volume2, VolumeX, Sparkles, Wand2, Pencil, MessageSquarePlus, FileText, FileSearch, Briefcase, Clapperboard, Video, Film, Camera } from "lucide-react";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { AppMenu } from "@/components/AppMenu";
import { FeatureMenu } from "@/components/chat/FeatureMenu";
import { AI_MODES, type AiMode } from "@/lib/modes";
import { LogoMark } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { DictationBar } from "@/components/chat/DictationBar";
import { useDictation } from "@/hooks/use-dictation";
import { cancelSpeech, createSpeechStream } from "@/lib/speech";
import { SpeechControls } from "@/components/voice/SpeechControls";
import { getFirebaseAuth } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { DeviceActionCard } from "@/components/device/DeviceActionCard";
import { DeviceActionSequence } from "@/components/device/DeviceActionSequence";
import { type DeviceIntent } from "@/lib/device/intents";
import { RequestRouteCard } from "@/components/routing/RequestRouteCard";
import { type RequestRoute } from "@/lib/request-routing";
import { orchestrate } from "@/lib/orchestrator";

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("You are signed out.");
  return current.getIdToken();
}

export function PersonaChat({
  persona,
  title,
  subtitle,
  emptyTitle,
  emptyDescription,
  suggestions,
  placeholder,
  storageKey,
  toolbar,
  bodyExtras,
  headerExtra,
  renderAssistantFooter,
  voice = false,
}: {
  persona: "companion" | "frontier" | "lifematters";
  title: string;
  subtitle: string;
  emptyTitle: string;
  emptyDescription: string;
  suggestions: string[];
  placeholder: string;
  /** localStorage key used for this workspace's own remembered transcript. */
  storageKey: string;
  toolbar?: React.ReactNode;
  /** Extra fields sent with every request (e.g. the Deep Life Analysis flag). */
  bodyExtras?: Record<string, unknown>;
  /** Controls rendered next to the three-dot menu in the single header. */
  headerExtra?: React.ReactNode;
  /** Optional controls rendered under each completed assistant answer. */
  renderAssistantFooter?: (text: string) => React.ReactNode;
  /** Enables voice note input and spoken replies for this workspace. */
  voice?: boolean;
}) {
  const { profile } = useAuth();
  const [input, setInput] = useState("");
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<AiMode>("general");
  const [remember, setRemember] = useState(true);
  const [restored, setRestored] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const spokenRef = useRef<string>("");
  const spokenTextRef = useRef<string>("");
  const speechStreamRef = useRef<ReturnType<typeof createSpeechStream> | null>(null);

  const extrasKey = JSON.stringify(bodyExtras ?? {});
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: async () => ({
          persona,
          ...(JSON.parse(extrasKey) as Record<string, unknown>),
          userName: profile?.fullName ?? "",
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          localTime: new Date().toLocaleString(),
          idToken: await idToken().catch(() => ""),
        }),
      }),
    [persona, profile?.fullName, extrasKey],
  );

  const { messages, setMessages, sendMessage, status, stop } = useChat({
    id: persona,
    transport,
    onError: (error) => toast.error(error.message || "Something went wrong. Please try again."),
  });

  const isBusy = status === "submitted" || status === "streaming";

  // Restore this workspace's own conversation (opt-in memory the user controls).
  useEffect(() => {
    if (restored || typeof window === "undefined") return;
    setRestored(true);
    const saved = window.localStorage.getItem(storageKey);
    const prefs = window.localStorage.getItem(`${storageKey}:remember`);
    if (prefs === "off") {
      setRemember(false);
      return;
    }
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) setMessages(parsed);
    } catch {
      window.localStorage.removeItem(storageKey);
    }
  }, [restored, setMessages, storageKey]);

  useEffect(() => {
    if (!restored || typeof window === "undefined") return;
    if (!remember) {
      window.localStorage.removeItem(storageKey);
      return;
    }
    if (messages.length === 0) return;
    window.localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
  }, [messages, remember, restored, storageKey]);

  useEffect(() => {
    if (!isBusy) textareaRef.current?.focus();
  }, [isBusy]);

  const submit = useCallback(
    (text: string) => {
      const value = text.trim();
      if (!value || isBusy) return;
      setInput("");

      const orch = orchestrate(value, "companion");
      const messageId = `u_${Date.now().toString(36)}`;
      const turnKey = `turn_${persona}_${messageId}`;

      void sendMessage({ text: value }, { body: { idempotencyKey: turnKey, requestId: orch.id } });
    },
    [isBusy, persona, sendMessage],
  );

  const dictation = useDictation({
    manual: true,
    onTranscribed: (text) => {
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      textareaRef.current?.focus();
    },
  });

  const clearAll = useCallback(() => {
    setMessages([]);
    window.localStorage.removeItem(storageKey);
    toast.success("Conversation cleared.");
  }, [setMessages, storageKey]);

  const toggleRemember = () => {
    const next = !remember;
    setRemember(next);
    window.localStorage.setItem(`${storageKey}:remember`, next ? "on" : "off");
    if (!next) window.localStorage.removeItem(storageKey);
  };

  // --- auto-speech -----------------------------------------------------------

  const isSpeaking = status === "streaming";
  useEffect(() => {
    if (!speakReplies) {
      if (speechStreamRef.current) {
        cancelSpeech();
        speechStreamRef.current = null;
      }
      return;
    }

    if (!isSpeaking) {
      if (speechStreamRef.current) {
        speechStreamRef.current.end();
        speechStreamRef.current = null;
      }
      spokenRef.current = "";
      spokenTextRef.current = "";
      return;
    }

    const last = [...messages].reverse().find((m) => m.role === "assistant");
    const fullText = last?.parts
      .map((p) => (p.type === "text" ? (p as any).text : ""))
      .join("")
      .trim();

    if (!fullText || fullText === spokenTextRef.current) return;
    spokenTextRef.current = fullText;

    if (!speechStreamRef.current) {
      speechStreamRef.current = createSpeechStream({ voiceId: profile?.voiceId });
    }

    const newChunk = fullText.slice(spokenRef.current.length);
    if (newChunk) {
      speechStreamRef.current.push(newChunk);
      spokenRef.current = fullText;
    }
  }, [messages, isSpeaking, speakReplies, profile?.voiceId]);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-black">
      <header className="z-10 flex shrink-0 items-center justify-between border-b border-border/60 bg-black/60 px-4 py-3 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 -ml-2 text-silver"
            onClick={() => setFeaturesOpen(true)}
          >
            <Sparkles className="size-5" />
          </Button>
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold leading-tight">{title}</h2>
            <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {headerExtra}
          <button
            type="button"
            onClick={toggleRemember}
            className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
              remember
                ? "border-neon/40 bg-neon/10 text-foreground"
                : "border-border/60 text-muted-foreground"
            }`}
            title="You control whether this workspace remembers your conversation on this device."
          >
            Memory {remember ? "on" : "off"}
          </button>
          <AppMenu
            conversation={{
              messages,
              title,
              modelLabel: "BQ Sqwad AI",
              onClear: clearAll,
              onDelete: clearAll,
            }}
          />
        </div>
      </header>

      {toolbar ? (
        <div className="border-b border-border/60 px-3 py-2 text-xs text-muted-foreground">
          {toolbar}
        </div>
      ) : null}

      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="mx-auto w-full max-w-none px-1 sm:px-4">
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<LogoMark size="md" className="animate-float" />}
              title={emptyTitle}
              description={emptyDescription}
            >
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => submit(s)}
                    className="rounded-full border border-neon/30 bg-neon/5 px-4 py-2 text-xs text-silver transition-colors hover:bg-neon/15"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </ConversationEmptyState>
          ) : (
            messages.map((message, index) => {
              const text = message.parts
                .map((part) => (part.type === "text" ? (part as { text: string }).text : ""))
                .join("\n")
                .trim();
              const showFooter =
                message.role === "assistant" &&
                !!renderAssistantFooter &&
                text.length > 0 &&
                (index < messages.length - 1 || !isBusy);
              return (
                <Message key={message.id} from={message.role}>
                  <MessageContent>
                    {message.parts.map((part, i) =>
                      part.type === "text" ? (
                        <MessageResponse key={i}>{(part as { text: string }).text}</MessageResponse>
                      ) : part.type === "data-deviceAction" ? (
                        (() => {
                          const data = (
                            part as unknown as {
                              data: { intent?: DeviceIntent; intents?: DeviceIntent[] };
                            }
                          ).data;
                          const intents = data.intents ?? (data.intent ? [data.intent] : []);
                          return intents.length > 0 ? (
                            <DeviceActionSequence key={i} intents={intents} />
                          ) : null;
                        })()
                      ) : part.type === "data-requestRoute" ? (
                        <RequestRouteCard
                          key={i}
                          route={(part as unknown as { data: { route: RequestRoute } }).data.route}
                        />
                      ) : null,
                    )}
                    {showFooter ? <div className="mt-2">{renderAssistantFooter(text)}</div> : null}
                  </MessageContent>
                </Message>
              );
            })
          )}
          {status === "submitted" && (
            <Message from="assistant">
              <MessageContent>
                <Shimmer>Thinking...</Shimmer>
              </MessageContent>
            </Message>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="border-t border-border/60 px-3 pb-3 pt-3">
        <PromptInput
          className="mx-auto w-full max-w-none rounded-[28px] border-neon/25"
          onSubmit={(_, event) => {
            event.preventDefault();
            submit(input);
          }}
        >
          <PromptInputTextarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={placeholder}
            className="max-h-40 min-h-[44px] text-base"
          />
          <PromptInputFooter className="justify-end py-1">
            <div className="mr-auto flex items-center gap-1">
              {voice && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={
                    dictation.state === "recording" ? "Stop recording" : "Record a voice note"
                  }
                  title="Voice note"
                  onClick={() => void dictation.start()}
                  disabled={dictation.state === "transcribing"}
                  className={dictation.state === "recording" ? "text-destructive" : ""}
                >
                  <Mic className="size-4" />
                </Button>
              )}
              {speakReplies && <SpeechControls />}
              <button
                type="button"
                onClick={() => setSpeakReplies(!speakReplies)}
                className={`flex size-9 items-center justify-center rounded-xl transition-colors ${
                  speakReplies ? "text-neon bg-neon/10" : "text-muted-foreground hover:bg-white/5"
                }`}
                title={speakReplies ? "Stop reading replies out loud" : "Read replies out loud"}
              >
                {speakReplies ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              </button>
            </div>
            {voice && (
              <DictationBar
                state={dictation.state}
                level={dictation.level}
                seconds={dictation.seconds}
                language={dictation.language}
                onLanguageChange={dictation.setLanguage}
                onStop={dictation.stop}
              />
            )}
            <PromptInputSubmit
              status={status}
              onClick={isBusy ? () => void stop() : undefined}
              disabled={!input.trim() && !isBusy}
            />
          </PromptInputFooter>
        </PromptInput>
      </div>

      <FeatureMenu
        open={featuresOpen}
        onOpenChange={setFeaturesOpen}
        activeMode={activeMode}
        onSelectMode={(mode) => {
          setActiveMode(mode);
          const config = AI_MODES.find(m => m.id === mode);
          if (config?.to) window.location.href = config.to;
        }}
      />
    </div>
  );
}