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
      // The companion shares the ONE orchestration layer: phone commands run on
      // the device, and Learning / Studio / Advice requests go to the product
      // that owns them (with their own access and the main credit wallet).
      const plan =
        persona === "companion"
          ? orchestrate(value, "companion", {
              recentText: messages
                .slice(-4)
                .flatMap((m) =>
                  (m.parts ?? []).map((part) =>
                    part.type === "text" ? (part as { text: string }).text : "",
                  ),
                )
                .join(" "),
            })
          : ({ kind: "model" } as const);
      if (plan.kind !== "model") {
        setInput("");
        let part: any;
        
        if (plan.kind === "device") {
          part = { type: "data-deviceAction", data: { intents: plan.intents } };
        } else if (plan.kind === "clarify") {
          part = { type: "text", text: plan.question };
        } else if (plan.kind === "task") {
          void sendMessage({ text: `[Autonomous Objective]: ${plan.objective}` });
          return;
        } else if (plan.kind === "research") {
          void sendMessage({ text: plan.question, deep: true } as any);
          return;
        } else {
          part = { type: "data-requestRoute", data: { route: (plan as any).route } };
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `u_${Date.now().toString(36)}`,
            role: "user",
            parts: [{ type: "text", text: value }],
          } as UIMessage,
          {
            id: `a_${Date.now().toString(36)}`,
            role: "assistant",
            parts: [part] as unknown as UIMessage["parts"],
          } as UIMessage,
        ]);
        textareaRef.current?.focus();
        return;
      }
      setInput("");
      void sendMessage({ text: value });
      textareaRef.current?.focus();
    },
    [isBusy, messages, persona, sendMessage, setMessages],
  );

  // Voice note input: record, transcribe on the existing secure endpoint, send.
  const dictation = useDictation({
    onTranscribed: (text) => submit(text),
    onError: (message) => toast.error(message),
  });

  // Spoken replies: the voice starts on the first words and keeps speaking as
  // the answer streams in — it never waits for the response to finish.
  const lastAssistant = useMemo(() => {
    const last = [...messages].reverse().find((m) => m.role === "assistant");
    if (!last) return null;
    const text = last.parts
      .map((part) => (part.type === "text" ? (part as { text: string }).text : ""))
      .join("\n")
      .trim();
    return text ? { id: last.id, text } : null;
  }, [messages]);

  useEffect(() => {
    if (!voice || !speakReplies || !lastAssistant) return;
    if (spokenRef.current !== lastAssistant.id) {
      spokenRef.current = lastAssistant.id;
      spokenTextRef.current = "";
      speechStreamRef.current = createSpeechStream();
    }
    const stream = speechStreamRef.current;
    if (!stream) return;
    if (lastAssistant.text.length > spokenTextRef.current.length) {
      stream.push(lastAssistant.text.slice(spokenTextRef.current.length));
      spokenTextRef.current = lastAssistant.text;
    }
    if (status !== "streaming") {
      stream.end();
      speechStreamRef.current = null;
    }
  }, [voice, speakReplies, status, lastAssistant]);

  useEffect(() => () => cancelSpeech(), []);

  const clearAll = useCallback(() => {
    setMessages([]);
    if (typeof window !== "undefined") window.localStorage.removeItem(storageKey);
  }, [setMessages, storageKey]);

  const toggleRemember = () => {
    const next = !remember;
    setRemember(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(`${storageKey}:remember`, next ? "on" : "off");
      if (!next) window.localStorage.removeItem(storageKey);
    }
  };

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <LogoMark size="sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {headerExtra}
          {voice && <SpeechControls />}
          {voice && (
            <button
              type="button"
              onClick={() => {
                const next = !speakReplies;
                setSpeakReplies(next);
                if (!next) cancelSpeech();
              }}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                speakReplies
                  ? "border-neon/40 bg-neon/10 text-foreground"
                  : "border-border/60 text-muted-foreground"
              }`}
              title="Read replies aloud"
            >
              {speakReplies ? <Volume2 className="size-3" /> : <VolumeX className="size-3" />}
              Voice {speakReplies ? "on" : "off"}
            </button>
          )}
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
            {voice && (
              <div className="mr-auto flex items-center gap-1">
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
                <DictationBar
                  state={dictation.state}
                  level={dictation.level}
                  seconds={dictation.seconds}
                  language={dictation.language}
                  onLanguageChange={dictation.setLanguage}
                  onStop={dictation.stop}
                />
              </div>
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
          // Standard switching logic from ChatWindow can be ported here or 
          // handled via a shared hook/navigation if needed.
          // For now, allow navigation to external routes.
          const config = AI_MODES.find(m => m.id === mode);
          if (config?.to) window.location.href = config.to;
        }}
      />
    </div>
  );
}
