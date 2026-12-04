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
import { Mic, Volume2, VolumeX, Sparkles, Wand2, Pencil, MessageSquarePlus, FileText, FileSearch, Briefcase, Clapperboard, Video, Film, Camera, PlusIcon, MoreVertical, Menu, Loader2 } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { AnnouncementBanner } from "@/components/AnnouncementBanner";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse, MessageToolbar } from "@/components/ai-elements/message";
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
import { QuotaBadge } from "@/components/quota/QuotaBadge";
import { CreditBalancePill } from "@/components/credits/FeatureCreditBar";
import { DictationBar } from "@/components/chat/DictationBar";
import { VoiceVisualizer } from "@/components/chat/VoiceVisualizer";
import { useDictation } from "@/hooks/use-dictation";
import { cancelSpeech, createSpeechStream } from "@/lib/speech";
import { SpeechControls } from "@/components/voice/SpeechControls";
import { getFirebaseAuth } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { promptSignIn } from "@/lib/sign-in-prompt";
import { DeviceActionCard } from "@/components/device/DeviceActionCard";
import { DeviceActionSequence } from "@/components/device/DeviceActionSequence";
import { type DeviceIntent } from "@/lib/device/intents";
import { RequestRouteCard } from "@/components/routing/RequestRouteCard";
import { type RequestRoute } from "@/lib/request-routing";
import { orchestrate } from "@/lib/orchestrator";
import { cn } from "@/lib/utils";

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
  workspaceHero,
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
  /** Optional plan-specific visual header kept inside the full-screen workspace. */
  workspaceHero?: React.ReactNode;
  /** Optional controls rendered under each completed assistant answer. */
  renderAssistantFooter?: (text: string) => React.ReactNode;
  /** Enables voice note input and spoken replies for this workspace. */
  voice?: boolean;
}) {
  const { profile, user } = useAuth();
  const navigate = useNavigate();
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

  useEffect(() => {
    if (!window.visualViewport) return;

    const handleViewportChange = () => {
      const viewport = window.visualViewport;
      if (!viewport) return;
      
      const container = document.getElementById('persona-composer-container');
      if (!container) return;

      const height = viewport.height;
      const offset = window.innerHeight - height;
      
      // Pin to bottom of visual viewport
      // If offset is near zero, reset to normal position
      if (offset > 40) {
        container.style.transform = `translateY(-${offset}px)`;
        container.style.paddingBottom = '4px';
      } else {
        container.style.transform = 'translateY(0)';
        container.style.paddingBottom = 'calc(12px + env(safe-area-inset-bottom))';
      }
    };

    window.visualViewport.addEventListener('resize', handleViewportChange);
    window.visualViewport.addEventListener('scroll', handleViewportChange);
    handleViewportChange();

    return () => {
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
      window.visualViewport?.removeEventListener('scroll', handleViewportChange);
    };
  }, []);

  const extrasKey = JSON.stringify(bodyExtras ?? {});
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: async (): Promise<Record<string, string>> => {
          const token = await idToken().catch(() => "");
          return token ? { Authorization: `Bearer ${token}` } : {};
        },
        body: async () => ({
          persona,
          mode: persona,
          ...(JSON.parse(extrasKey) as Record<string, unknown>),
          userName: profile?.fullName ?? "",
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          localTime: new Date().toLocaleString(),
          idToken: await idToken().catch(() => ""),
        }),
      }),
    [persona, profile?.fullName, extrasKey, idToken],
  );

  const { messages, setMessages, sendMessage, status, stop } = useChat({
    id: persona,
    transport,
    onError: (error) => {
      toast.error(
        <div className="flex flex-col gap-2">
          <span>{error.message || "Something went wrong. Please try again."}</span>
          <Button 
            variant="outline" 
            size="sm" 
            className="w-fit h-7 text-[10px] border-white/20 hover:bg-white/10"
            onClick={() => {
              const lastUser = [...messages].reverse().find((m) => m.role === "user");
              if (lastUser) {
                const textPart = lastUser.parts?.find((p) => p.type === "text") as { text: string } | undefined;
                if (textPart) void sendMessage({ text: textPart.text });
              }
            }}
          >
            Retry
          </Button>
        </div>,
        { duration: 5000 }
      );
    },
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
      if (!user) { promptSignIn(); return; }
      setInput("");

      const orch = orchestrate(value, "companion");
      const messageId = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const turnKey = `turn_${persona}_${messageId}`;

      void sendMessage({ text: value }, { body: { idempotencyKey: turnKey, requestId: orch.id } });
    },
    [isBusy, persona, sendMessage, user],
  );

  const dictation = useDictation({
    manual: true,
    autoTranscribe: true,
    silenceThresholdMs: 1500,
    onTranscribed: (text) => {
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      textareaRef.current?.focus();
    },
  });

  const copyMessage = useCallback(async (msg: UIMessage) => {
    const text = msg.parts.map(p => p.type === "text" ? (p as any).text : "").join("").trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied to clipboard.");
    } catch { toast.error("Copy failed."); }
  }, []);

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
    <div className={cn(
      "relative flex h-dvh w-full flex-col overflow-hidden",
      persona === "companion" && "bg-gradient-to-b from-blue-950 via-slate-950 to-black",
      persona === "frontier" && "bg-gradient-to-b from-indigo-950 via-slate-950 to-black",
      persona === "lifematters" && "bg-gradient-to-b from-sky-950 via-slate-950 to-black"
    )}>
      <header className={cn("z-40 flex shrink-0 flex-col border-b border-white/10 bg-black/35 backdrop-blur-xl", persona === "companion" && "border-blue-400/20", persona === "frontier" && "border-indigo-400/20", persona === "lifematters" && "border-sky-400/20")} style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <AnnouncementBanner />
        <div className="flex h-16 items-center gap-1 px-3 sm:px-4">
          <div className="flex min-w-0 shrink-0 items-center ml-2">
            <LogoMark size="sm" />
            <div className="ml-3 min-w-0">
              <h2 className="truncate font-display text-lg font-black tracking-tight text-white uppercase sm:text-xl">
                BQ <span className="text-gradient">Sqwad AI</span>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-[0.65rem] font-black uppercase tracking-[0.2em] text-white/70">
                  {subtitle}
                </p>
                {persona === "lifematters" && <QuotaBadge feature="lifematters" />}
                <CreditBalancePill featureName={subtitle} />
              </div>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 text-silver hover:text-white"
              onClick={() => navigate({ to: "/chat" })}
            >
              <MessageSquarePlus className="size-6" />
            </Button>
            <AppMenu
              conversation={{
                messages,
                title,
                modelLabel: "BQ Sqwad AI",
                onClear: clearAll,
                onDelete: clearAll,
              }}
              triggerIcon={<Menu className="size-6 text-silver" />}
            />
          </div>
        </div>
      </header>

      {toolbar ? (
        <div className="border-b border-border/60 px-3 py-2 text-xs text-muted-foreground">
          {toolbar}
        </div>
      ) : null}

      {workspaceHero ? (
        <div className="mx-auto w-full max-w-5xl shrink-0 px-3 pt-2 sm:px-5 [&>section]:mb-1 [&>section]:p-3 sm:[&>section]:p-4">
          {workspaceHero}
        </div>
      ) : null}

      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="mx-auto w-full max-w-none px-1 sm:px-4">
          {messages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center h-full min-h-[50vh]">
              <div className="mb-6 flex animate-[spin_3s_linear_infinite] items-center justify-center motion-reduce:animate-none">
                <LogoMark size="lg" />
              </div>
              <h1 className="mb-3 text-3xl font-black tracking-tight text-white uppercase sm:text-4xl">
                BQ <span className="text-gradient">Sqwad AI</span>
              </h1>
              <p className="max-w-xs text-sm font-medium text-white/60 sm:text-base">
                {emptyDescription}
              </p>
            </div>
          ) : (

            messages.map((message, index) => (
                <Message key={message.id} from={message.role} data-from={message.role}>
                  <MessageContent>
                    {message.parts.map((part, i) =>
                      part.type === "text" ? (
                        <MessageResponse key={i} className="text-[1.0625rem] leading-relaxed text-white/95">
                          {(part as { text: string }).text}
                        </MessageResponse>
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
                    {message.role === "assistant" &&
                      !!renderAssistantFooter &&
                      (index < messages.length - 1 || !isBusy) && (
                        <div className="mt-2">
                          {renderAssistantFooter(
                            message.parts
                              .map((p) => (p.type === "text" ? (p as { text: string }).text : ""))
                              .join("")
                              .trim()
                          )}
                        </div>
                      )}
                  </MessageContent>
                  <MessageToolbar 
                    chatId={persona}
                    messageId={message.id}
                    content={message.parts.map((p) => (p.type === "text" ? (p as { text: string }).text : "")).join("").trim()}
                    onVoice={voice ? () => { const s = createSpeechStream({ voiceId: profile?.voiceId }); s.push(message.parts.map((p) => (p.type === "text" ? (p as { text: string }).text : "")).join("").trim()); s.end(); } : undefined}
                    onCopy={() => copyMessage(message)}
                    className={message.role === "user" ? "justify-end" : ""}
                  />
                </Message>
            ))
          )}
          {isBusy && (
            <Message from="assistant">
              <MessageContent>
                <Shimmer>Thinking...</Shimmer>
              </MessageContent>
            </Message>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div 
        className="z-30 w-full bg-black/95 px-2 pt-2 transition-all duration-200 sticky bottom-0 border-t border-white/5" 
        id="persona-composer-container"
      >
         <div className="relative mx-auto w-full max-w-4xl">
            {/* CROSS / FEATURES BUTTON anchored to composer top */}
            <div id="persona-features-btn" className="absolute -top-14 right-2 sm:right-4">
              <Button 
                type="button" 
                variant="ghost" 
                size="icon" 
                className="h-12 w-12 rounded-full border-2 border-white/20 bg-black/60 text-white shadow-xl hover:bg-white/10 hover:border-white/30 backdrop-blur-md transition-all active:scale-90" 
                onClick={() => setFeaturesOpen(true)}
              >
                <PlusIcon className="size-7" strokeWidth={3} />
              </Button>
            </div>

            <PromptInput
              className={cn(
                "mx-auto w-full max-w-none rounded-[28px] border-[3px] border-primary/60 bg-black shadow-lg transition-all duration-300 ring-1 ring-white/10",
                (dictation.state as string) === 'recording' && "border-destructive/80 ring-2 ring-destructive/20"
              )}
              onSubmit={(_, event) => {
                event.preventDefault();
                submit(input);
              }}
            >
              <div className="flex w-full flex-col">
                <div className="grid grid-cols-[48px_1fr_48px_48px] items-center w-full px-2 py-2 gap-1 min-h-[64px]">
                  {/* LEFT CONTROLS - Fixed space */}
                  <div className="flex flex-col items-center gap-1 self-end pb-1 shrink-0 w-12">
                    {voice && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Voice note"
                        className={cn(
                          "h-12 w-12 text-silver hover:text-white transition-colors",
                          (dictation.state as string) === "recording" && "text-destructive"
                        )}
                        onClick={() => (dictation.state === "recording" ? dictation.stop() : dictation.start())}
                      >
                        <Mic className="size-7" />
                      </Button>
                    )}
                  </div>

                  <div className="relative flex items-center w-full overflow-hidden self-stretch">
                    {(dictation.state as string) === 'recording' ? (
                      <div className="flex w-full items-center px-2 min-h-[64px] bg-black/40 rounded-2xl">
                        <VoiceVisualizer level={dictation.level} active={true} className="h-10 flex-1" />
                        <div className="ml-2 text-xs font-bold text-destructive/80 tabular-nums w-12">
                          {Math.floor(dictation.seconds / 60)}:{(dictation.seconds % 60).toString().padStart(2, '0')}
                        </div>
                      </div>
                    ) : (dictation.state as string) === 'transcribing' ? (
                      <div className="flex w-full items-center px-2 gap-2 text-silver/60 animate-pulse min-h-[64px] bg-black/40 rounded-2xl">
                        <Loader2 className="size-4 animate-spin" />
                        <span className="text-sm font-medium">Processing speech...</span>
                      </div>
                    ) : (
                      <PromptInputTextarea
                        ref={textareaRef}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder={placeholder}
                        className="w-full bg-transparent px-2 py-4 text-[1.125rem] font-bold text-white placeholder:text-silver/60 resize-none border-none focus:ring-0 leading-relaxed max-h-[200px] overflow-y-auto scrollbar-hide whitespace-pre-wrap break-words"
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            submit(input);
                          }
                        }}
                      />
                    )}
                  </div>

                  {/* READ ALOUD TOGGLE */}
                  <div className="flex items-center justify-center shrink-0 self-end pb-1 w-12">
                    <button
                      type="button"
                      onClick={() => setSpeakReplies(!speakReplies)}
                      className={cn(
                        "flex size-11 items-center justify-center rounded-xl transition-colors",
                        speakReplies ? "text-primary bg-primary/10" : "text-muted-foreground hover:bg-white/5"
                      )}
                      title={speakReplies ? "Stop reading" : "Read aloud"}
                    >
                      {speakReplies ? <Volume2 className="size-6" /> : <VolumeX className="size-6" />}
                    </button>
                  </div>

                  {/* SEND on RIGHT - Reserved space */}
                  <div className="flex items-center justify-center shrink-0 self-end pb-1 w-12">
                    <PromptInputSubmit
                      status={status}
                      onClick={isBusy ? () => void stop() : undefined}
                      disabled={!input.trim() && !isBusy && (dictation.state === 'idle' || dictation.state === 'error')}
                      className="h-12 w-12 rounded-full"
                    />
                  </div>
                </div>
              </div>
            </PromptInput>
          </div>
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