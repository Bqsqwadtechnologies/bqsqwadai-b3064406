import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { speakText } from "@/lib/speech";
import { useThemeStore } from "@/lib/theme-store";

import { useChat } from "@ai-sdk/react";
import { trackEvent } from "@/lib/analytics";
import { DefaultChatTransport, type UIMessage } from "ai";
import {
  Camera,
  Check,
  ExternalLink,
  Clapperboard,
  Download,
  Globe,
  Languages,
  Menu,
  MessageSquarePlus,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  Pin,
  RefreshCcw,
  Search,
  Sparkle,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
  Video,
  VideoOff,
  Wifi,
  AlertTriangle,
} from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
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
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AppMenu, transcript } from "@/components/AppMenu";
import { LogoMark } from "@/components/Logo";
import { ChatDrawer } from "@/components/chat/ChatDrawer";
import { ModeSwitcher } from "@/components/chat/ModeSwitcher";
import { AI_MODES, type AiMode } from "@/lib/modes";
import { PersonaChat } from "@/components/chat/PersonaChat";
import { DictationBar } from "@/components/chat/DictationBar";
import { useDictation } from "@/hooks/use-dictation";
import { useReadAloud } from "@/hooks/use-read-aloud";
import { useLive } from "@/lib/live/live-context";
import { LiveWindow } from "@/components/live/LiveWindow";
import { DeviceActionCard } from "@/components/device/DeviceActionCard";
import { DeviceActionSequence } from "@/components/device/DeviceActionSequence";
import { type DeviceIntent } from "@/lib/device/intents";
import { RequestRouteCard } from "@/components/routing/RequestRouteCard";
import { type RequestRoute } from "@/lib/request-routing";
import { orchestrate } from "@/lib/orchestrator";
import { formatAiAge, getAiBirthday } from "@/lib/ai-birthday";
import { useAuth } from "@/lib/auth-context";
import { useCredits } from "@/lib/credits-context";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  deleteMyChat,
  getMyChat,
  listMyChats,
  saveMyChat,
  updateMyChat,
} from "@/lib/chat.functions";

type ChatSummary = {
  id: string;
  title: string;
  preview: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  archived: boolean;
};

const SUGGESTIONS = [
  "How old are you today?",
  "Plan my day in 5 steps",
  "Explain photosynthesis simply",
  "Translate 'good morning' to Japanese",
];

const newChatId = () => `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

type WebSearchOutput = {
  query?: string;
  results?: Array<{ title: string; url: string; snippet: string }>;
  provider?: string;
  limited?: boolean;
  error?: string;
};

function SearchSources({ output }: { output: WebSearchOutput }) {
  const results = output.results ?? [];
  return (
    <div className="rounded-lg border border-neon/30 bg-neon/5 p-3 text-xs">
      <p className="mb-2 flex items-center gap-2 font-medium text-neon">
        <Globe className="size-3.5" />
        Live web search{output.query ? `: "${output.query}"` : ""}
        {output.provider ? (
          <span className="text-muted-foreground">. {output.provider}</span>
        ) : null}
      </p>
      {results.length === 0 ? (
        <p className="text-muted-foreground">
          {output.error ? `Search failed: ${output.error}` : "No web results found."}
        </p>
      ) : (
        <ol className="space-y-1">
          {results.map((r, i) => (
            <li key={r.url}>
              <a
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-start gap-1 text-silver hover:text-neon"
              >
                <span className="text-muted-foreground">{i + 1}.</span>
                <span className="underline-offset-2 hover:underline">{r.title}</span>
                <ExternalLink className="mt-0.5 size-3 shrink-0" />
              </a>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("You are signed out.");
  return current.getIdToken();
}

export function ChatWindow() {
  const { profile, signOut } = useAuth();
  const { theme } = useThemeStore();

  const { refresh: refreshCredits, ensureFreeChat, openUpgrade } = useCredits();
  const { startLive } = useLive();
  const navigate = useNavigate();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatId, setChatId] = useState(() => newChatId());
  const [initialMessages, setInitialMessages] = useState<UIMessage[]>([]);
  const [aiAge, setAiAge] = useState("");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<AiMode>("general");
  const [workspacesOpen, setWorkspacesOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const savedRef = useRef<string>("");
  const lastRequestIdRef = useRef<string | null>(null);
  const activeChatIdRef = useRef<string>(chatId);

  useEffect(() => {
    activeChatIdRef.current = chatId;
  }, [chatId]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: async () => ({
          aiAge,
          chatId,
          userName: profile?.fullName ?? "",
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          localTime: new Date().toLocaleString(),
          idToken: await idToken().catch(() => ""),
        }),
      }),
    [aiAge, chatId, profile?.fullName],
  );

  const chat = useChat({
    id: chatId,
    messages: initialMessages,
    transport,
    experimental_throttle: 50, // Smoother UI updates for streaming
    onError: (error) => {
      const message = error.message || "";
      if (/\b(credit|credits|usage limit|allowance)\b/i.test(message)) {
        openUpgrade(message);
        return;
      }
      // Detect potentially empty/invalid response errors
      if (message.includes(" context lost") || !message) {
         toast.error("Conversation context lost. Please try regenerating.");
         return;
      }
      toast.error(message || "BQ Sqwad AI could not complete that request.");
    },
    onFinish: (result) => {
      // result has message property in recent SDK versions
      const message = (result as any).message;
      const content = message?.parts?.map((p: any) => p.type === "text" ? (p as any).text : "").join("").trim();
      if (!content && status !== 'streaming') {
        console.warn("[chat] Received empty response onFinish");
      }
      void refreshCredits();
      void refreshChats();
    },
  });

  const { messages, sendMessage, setMessages, status, stop } = chat;
  const { isMuted, toggleMute, isCameraOn, toggleCamera } = useLive();

  useEffect(() => {
    if (profile?.uid) {
      const freshId = newChatId();
      setChatId(freshId);
      activeChatIdRef.current = freshId;
      setInitialMessages([]);
      setMessages([]);
      savedRef.current = "";
      void refreshChats();
    }
  }, [profile?.uid, setMessages]);

  useEffect(() => {
    setAiAge(formatAiAge(getAiBirthday(profile?.createdAt ? new Date(profile.createdAt) : undefined)));
  }, [profile?.createdAt]);

  const refreshChats = useCallback(async () => {
    if (!profile?.uid) return;
    try {
      const token = await idToken();
      const { chats: list } = await listMyChats({ data: { idToken: token } });
      setChats(list as ChatSummary[]);
    } catch {
      /* ignore */
    } finally {
      setHistoryLoading(false);
    }
  }, [profile?.uid]);

  const reload = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser) {
      const textPart = lastUser.parts?.find((p) => p.type === "text") as { text: string } | undefined;
      if (textPart) void sendMessage({ text: textPart.text });
    }
  };

  const isBusy = status === "submitted" || status === "streaming";
  const { readAloud, toggleReadAloud } = useReadAloud(messages, status === "streaming");

  useEffect(() => {
    if (status !== "submitted") return;
    const timer = window.setTimeout(() => {
      stop();
      toast.error("The AI is taking too long to respond.");
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [status, stop]);

  useEffect(() => {
    if (!isBusy) textareaRef.current?.focus();
  }, [chatId, isBusy]);

  useEffect(() => {
    if (isBusy || messages.length === 0 || activeChatIdRef.current !== chatId) return;
    const snapshot = JSON.stringify(messages);
    if (savedRef.current === snapshot) return;
    savedRef.current = snapshot;
    void (async () => {
      try {
        const token = await idToken();
        if (activeChatIdRef.current === chatId) {
          await saveMyChat({ data: { idToken: token, chatId, messagesJson: snapshot } });
        }
      } catch { /* ignore */ }
    })();
  }, [messages, isBusy, chatId]);

  const submit = useCallback(
    (text: string) => {
      const value = text.trim();
      if ((!value && files.length === 0) || isBusy) return;
      if (!ensureFreeChat()) return;
      
      const recentText = messages.slice(-4).flatMap(m => (m.parts ?? []).map(p => p.type === "text" ? (p as any).text : "")).join(" ");
      const plan = orchestrate(value, "chat", { hasAttachments: files.length > 0, recentText });
      
      if (plan.kind !== "model") {
        setInput("");
        // Handling non-model plans (simplified for brevity)
        toast.info("Processing " + plan.kind);
        return;
      }

      setInput("");
      const attached = files;
      setFiles([]);
      
      const messageId = `u_${Date.now().toString(36)}`;
      const turnKey = `turn_${chatId}_${messageId}`;

      if (attached.length === 0) {
        void sendMessage({ text: value }, { body: { idempotencyKey: turnKey, requestId: plan.id } });
      } else {
        void (async () => {
          try {
            const fileParts = await Promise.all(attached.map(async file => ({
              name: file.name,
              contentType: file.type || "application/octet-stream",
              url: await readAsDataUrl(file),
              size: file.size,
            })));
            await sendMessage({ text: value || "Analyze this." }, { body: { attachments: fileParts, idempotencyKey: turnKey, requestId: plan.id } });
          } catch (e) { toast.error("Attachment failed."); }
        })();
      }
    },
    [files, isBusy, messages, sendMessage, ensureFreeChat, chatId]
  );

  const dictation = useDictation({
    manual: true,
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

  const copyConversation = useCallback(async () => {
    const body = transcript(messages);
    if (!body) return toast.error("Conversation is empty.");
    try {
      await navigator.clipboard.writeText(body);
      toast.success("Transcript copied.");
    } catch { toast.error("Copy failed."); }
  }, [messages]);

  const deleteChat = useCallback(async (id: string) => {
    try {
      const token = await idToken();
      await deleteMyChat({ data: { idToken: token, chatId: id } });
      setChats(prev => prev.filter(c => c.id !== id));
      if (chatId === id) {
        const freshId = newChatId();
        setChatId(freshId);
        setMessages([]);
      }
      toast.success("Chat deleted.");
    } catch { toast.error("Delete failed."); }
  }, [chatId]);

  const selectChat = useCallback(async (id: string) => {
    if (id === chatId) return;
    setChatId(id);
    activeChatIdRef.current = id;
    setInitialMessages([]);
    setMessages([]);
    savedRef.current = "";
    try {
      const token = await idToken();
      const { chat: data } = await getMyChat({ data: { idToken: token, chatId: id } });
      if (data?.messagesJson) {
        const msgs = JSON.parse(data.messagesJson);
        setInitialMessages(msgs);
        setMessages(msgs);
        savedRef.current = data.messagesJson;
      }
    } catch { toast.error("Load failed."); }
  }, [chatId, setMessages]);

  const createNewChat = useCallback(() => {
    const freshId = newChatId();
    setChatId(freshId);
    activeChatIdRef.current = freshId;
    setInitialMessages([]);
    setMessages([]);
    savedRef.current = "";
    setHistoryOpen(false);
  }, [setMessages]);

  const addFiles = useCallback((incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    const accepted: File[] = [];
    for (const file of Array.from(incoming)) {
      if (file.size > 20 * 1024 * 1024) { toast.error(`${file.name} is > 20MB.`); continue; }
      accepted.push(file);
    }
    if (accepted.length === 0) return;
    setFiles((prev) => [...prev, ...accepted].slice(0, 10));
  }, []);

  const handleModeChange = (mode: AiMode) => {
    const config = AI_MODES.find(m => m.id === mode);
    if (config?.to && !config.isPersona) {
      void navigate({ to: config.to });
      return;
    }
    setActiveMode(mode);
    if (mode === "live-voice") {
       void startLive();
    }
  };

  const currentModeConfig = AI_MODES.find(m => m.id === activeMode);

  return (
    <div 
      className={cn("relative flex h-screen w-full flex-col overflow-hidden bg-black", theme.wallpaper ? "bg-transparent" : "bg-black")}
    >
      {theme.wallpaper && (
        <div className="absolute inset-0 pointer-events-none z-0" style={{ 
          backgroundImage: `url(${theme.wallpaper})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          opacity: theme.opacity,
          filter: `blur(${theme.blur}px) brightness(${theme.brightness})`
        }} />
      )}
      
      <header className="z-40 flex h-16 shrink-0 items-center justify-between border-b border-border/40 bg-black/60 px-4 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setHistoryOpen(true)} className="lg:hidden h-12 w-12">
            <Menu className="size-8" />
          </Button>
          <div className="flex items-center gap-2">
             <LogoMark size="sm" />
             <span className="hidden text-xl font-bold tracking-tight text-white sm:inline">BQ Sqwad AI</span>
          </div>
        </div>

        <ModeSwitcher 
          activeMode={activeMode} 
          onModeChange={handleModeChange}
          className="mx-4 hidden lg:flex flex-1 max-w-2xl bg-transparent border-none" 
        />

        <div className="flex items-center gap-2">
          <AppMenu 
            conversation={messages.length > 0 ? { messages, title: chatId, modelLabel: "Luna 5.6", onClear: () => setMessages([]), onDelete: () => deleteChat(chatId) } : undefined} 
            onSignOut={async () => {
              await signOut();
              await navigate({ to: "/login", replace: true });
            }}
          />
        </div>
      </header>

      <div className="lg:hidden z-30">
        <ModeSwitcher activeMode={activeMode} onModeChange={handleModeChange} />
      </div>

      <main className="relative z-10 flex flex-1 overflow-hidden">
        <aside className="hidden w-72 shrink-0 border-r border-border/40 bg-black/40 lg:block">
          <ChatDrawer chats={chats} activeId={chatId} onSelect={selectChat} onNew={createNewChat} onDelete={deleteChat} loading={historyLoading} />
        </aside>

        <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
          <SheetContent side="left" className="w-[85%] border-r border-border/40 bg-black p-0 sm:max-w-sm">
            <ChatDrawer chats={chats} activeId={chatId} onSelect={selectChat} onNew={createNewChat} onDelete={deleteChat} onClose={() => setHistoryOpen(false)} loading={historyLoading} />
          </SheetContent>
        </Sheet>

        <div className="relative flex flex-1 flex-col overflow-hidden touch-none">
          {currentModeConfig?.isPersona ? (
            <PersonaChat
              persona={activeMode as any}
              title={currentModeConfig.label}
              subtitle="Specialized AI Assistant"
              emptyTitle={`Meet ${currentModeConfig.label}`}
              emptyDescription={`Your ${currentModeConfig.label} is here to help.`}
              suggestions={SUGGESTIONS}
              placeholder={`Message ${currentModeConfig.label}...`}
              storageKey={`persona:${activeMode}`}
            />
          ) : activeMode === "live-voice" ? (
             <div className="flex-1 flex flex-col items-center justify-center bg-black p-6 text-center">
                <div className="size-48 rounded-full bg-neon/20 animate-pulse flex items-center justify-center">
                  <Mic className="size-20 text-neon" />
                </div>
                <h2 className="mt-8 text-3xl font-bold">AI Live Voice</h2>
                <p className="mt-4 text-silver max-w-md text-lg">Speak naturally with BQ Sqwad AI. Listening...</p>
                <Button variant="outline" onClick={() => setActiveMode("general")} className="mt-8 rounded-full border-white/20">
                  Switch to Text
                </Button>
             </div>
          ) : activeMode === "live-camera" ? (
             <div className="flex-1 flex flex-col items-center justify-center bg-black p-6 text-center">
                <div className="size-48 rounded-2xl bg-neon/20 animate-pulse flex items-center justify-center">
                  <Camera className="size-20 text-neon" />
                </div>
                <h2 className="mt-8 text-3xl font-bold">AI Live Camera</h2>
                <p className="mt-4 text-silver max-w-md text-lg">Show the AI what you see. Analyzing video stream...</p>
                <Button variant="outline" onClick={() => setActiveMode("general")} className="mt-8 rounded-full border-white/20">
                  Switch to Text
                </Button>
             </div>
          ) : (
            <>
          <Conversation className="flex-1 touch-pan-y pointer-events-auto">
            <ConversationContent className="mx-auto w-full max-w-4xl px-4 py-4 md:px-6">
              {messages.length === 0 ? (
                <ConversationEmptyState title="How can I help you today?" description="Ask me anything, or try one of the suggestions below.">
                  <div className="mt-8 grid gap-2 sm:grid-cols-2">
                    {SUGGESTIONS.map(s => (
                      <button key={s} onClick={() => submit(s)} className="rounded-xl border border-border/40 bg-card/40 p-4 text-left font-medium hover:border-neon/50 hover:bg-neon/5 transition-colors">
                        {s}
                      </button>
                    ))}
                  </div>
                </ConversationEmptyState>
              ) : (
                messages.map((m, i) => {
                  const content = m.parts.map(p => p.type === "text" ? (p as any).text : "").join("").trim();
                  const isLast = i === messages.length - 1;
                  const isEmptyAssistant = m.role === "assistant" && !content && !isBusy && !m.parts.some(p => p.type === 'tool-call');

                  return (
                    <Message key={m.id} from={m.role}>
                      <MessageContent attachments={m.parts?.filter(p => p.type === 'file').map(p => (p as any).data)}>
                        {m.parts?.filter(p => p.type === "text").map((p, j) => (
                          <MessageResponse key={j} isAnimating={status === "streaming" && isLast}>{(p as any).text}</MessageResponse>
                        ))}
                        {isEmptyAssistant && (
                          <div className="flex flex-col gap-3 py-2">
                            <p className="text-muted-foreground italic flex items-center gap-2">
                              <AlertTriangle className="size-4 text-destructive" />
                              Unable to generate response.
                            </p>
                            <Button 
                              variant="outline" 
                              size="sm" 
                              onClick={() => reload()} 
                              className="w-fit gap-2 border-neon/30 hover:bg-neon/10"
                            >
                              <RefreshCcw className="size-4" /> Regenerate
                            </Button>
                          </div>
                        )}
                      </MessageContent>
                      {!isEmptyAssistant && (
                        <MessageToolbar 
                          chatId={chatId}
                          messageId={m.id}
                          content={content}
                          onVoice={() => speakText(content)}
                          onText={() => {
                            toast.info("Opening in workspace...");
                            navigate({ to: "/studio" });
                          }}
                        />
                      )}
                    </Message>
                  );
                })
              )}
            </ConversationContent>
            <ConversationScrollButton />
          </Conversation>

          <div className="sticky bottom-0 z-30 w-full bg-gradient-to-t from-black via-black/90 to-transparent pb-8 pt-12 px-4 md:px-6">
             <div className="mx-auto w-full max-w-4xl">
               <PromptInput onSubmit={(_, e) => { e.preventDefault(); submit(input); }} className="rounded-[32px] border-neon/30 bg-black/40 backdrop-blur-md">
                 <PromptInputTextarea ref={textareaRef} value={input} onChange={e => setInput(e.target.value)} placeholder="Message BQ Sqwad AI..." className="min-h-[60px] text-lg" />
                 <PromptInputFooter>
                    <PromptInputTools>
                      <Button variant="ghost" size="icon" className="h-10 w-10" onClick={() => fileInputRef.current?.click()}><Paperclip className="size-6" /></Button>
                    </PromptInputTools>
                    <div className="flex items-center gap-2">
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className={cn("h-10 w-10", dictation.state === 'recording' && "text-destructive animate-pulse")} 
                        onClick={() => dictation.state === 'recording' ? dictation.stop() : dictation.start()}
                      >
                        {dictation.state === 'recording' ? <MicOff className="size-6" /> : <Mic className="size-6" />}
                      </Button>
                      <PromptInputSubmit status={status} disabled={!input.trim() && files.length === 0 && !isBusy} className="h-10 w-10" />
                    </div>
                 </PromptInputFooter>
               </PromptInput>
             </div>
          </div>
          </>
          )}
        </div>
      </main>

      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={e => { addFiles(e.target.files); e.target.value = ""; }} />
    </div>
  );
}
