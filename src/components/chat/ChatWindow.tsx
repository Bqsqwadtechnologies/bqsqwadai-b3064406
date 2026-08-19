import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Moon,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  Pin,
  RefreshCcw,
  Search,
  Sparkle,
  Trash,
  Volume2,
  VolumeX,
  X,
  Zap,
  Plus,
  Video,
  VideoOff,
  Wifi,
  AlertTriangle,
  LayoutGrid,
  MoreVertical,
  Wand2,
  FileSearch,
  FileText,
  Briefcase,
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
import { LogoMark, LogoLink } from "@/components/Logo";
import { ChatDrawer } from "@/components/chat/ChatDrawer";
import { FeatureMenu } from "@/components/chat/FeatureMenu";
import { AttachmentTray } from "@/components/chat/AttachmentTray";
import { useComposerAttachments } from "@/hooks/use-composer-attachments";
import { AI_MODES, type AiMode } from "@/lib/modes";
import { PersonaChat } from "@/components/chat/PersonaChat";
import { DictationBar } from "@/components/chat/DictationBar";
import { useDictation } from "@/hooks/use-dictation";
import { useReadAloud } from "@/hooks/use-read-aloud";
import { useLive } from "@/lib/live/live-context";
import { LiveAssistant } from "@/components/assistant/LiveAssistant";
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

const SUGGESTIONS: string[] = [];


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
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const {
    attachments,
    add: addFiles,
    remove: removeAttachment,
    retry: retryAttachment,
    clear: clearAttachments,
    uploading: attachmentsUploading,
    readyParts,
  } = useComposerAttachments();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerContainerRef = useRef<HTMLDivElement>(null);
  const savedRef = useRef<string>("");
  const lastRequestIdRef = useRef<string | null>(null);
  const activeChatIdRef = useRef<string>(chatId);

  useEffect(() => {
    activeChatIdRef.current = chatId;
  }, [chatId]);

  useEffect(() => {
    if (!window.visualViewport) return;

    const handleViewportChange = () => {
      const viewport = window.visualViewport;
      if (!viewport) return;
      
      const container = document.getElementById('chat-composer-container');
      if (!container) return;

      const offset = window.innerHeight - viewport.height;
      if (offset > 0) {
        // Keyboard is likely open
        container.style.bottom = `${offset}px`;
      } else {
        container.style.bottom = '0px';
      }
    };

    window.visualViewport.addEventListener('resize', handleViewportChange);
    window.visualViewport.addEventListener('scroll', handleViewportChange);

    return () => {
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
      window.visualViewport?.removeEventListener('scroll', handleViewportChange);
    };
  }, []);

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
      toast.error(
        <div className="flex flex-col gap-2">
          <span>{message || "BQ Sqwad AI could not complete that request."}</span>
          <Button 
            variant="outline" 
            size="sm" 
            className="w-fit h-7 text-[10px] border-white/20 hover:bg-white/10"
            onClick={() => reload()}
          >
            Retry
          </Button>
        </div>,
        { duration: 5000 }
      );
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
      if ((!value && attachments.length === 0) || isBusy) return;
      if (attachmentsUploading) {
        toast.info("Please wait for the upload to finish.");
        return;
      }
      if (!ensureFreeChat()) return;
      
      const recentText = messages.slice(-4).flatMap(m => (m.parts ?? []).map(p => p.type === "text" ? (p as any).text : "")).join(" ");
      const plan = orchestrate(value, "chat", { hasAttachments: attachments.length > 0, recentText });
      
      if (plan.kind !== "model" && plan.kind !== "device") {
        // Only device intents are handled outside the normal model path now.
        // Creative, research, and task intents fall through to use model tools.
        setInput("");
        toast.info("Processing " + plan.kind);
        return;
      }


      setInput("");
      const fileParts = readyParts();
      clearAttachments();
      
      const messageId = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const turnKey = `turn_${chatId}_${messageId}`;

      if (fileParts.length === 0) {
        void sendMessage({ text: value }, { body: { idempotencyKey: turnKey, requestId: plan.id } });
      } else {
        void sendMessage(
          { text: value || "Analyze this." },
          { body: { attachments: fileParts, idempotencyKey: turnKey, requestId: plan.id } },
        );
      }
    },
    [attachments.length, attachmentsUploading, readyParts, clearAttachments, isBusy, messages, sendMessage, ensureFreeChat, chatId]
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

  const handleModeChange = (mode: AiMode) => {
    // Live Voice and Live Camera stay inside this shell: switching them must
    // not reload the app, drop the session or reset the conversation.
    if (mode === "general" || mode === "live-voice" || mode === "live-camera") {
      setActiveMode(mode);
      return;
    }
    const config = AI_MODES.find(m => m.id === mode);
    if (config?.to) {
      void navigate({ to: config.to });
      return;
    }
    setActiveMode(mode);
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
      
      <header
        className="z-40 flex shrink-0 flex-col border-b border-white/5 bg-black/60 backdrop-blur-xl"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="flex h-16 items-center gap-1 px-3 sm:px-4">
          <div className="flex min-w-0 shrink-0 items-center ml-2">
            <LogoLink showText={false} size="md" />
          </div>

          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="New chat"
              className="h-11 w-11"
              onClick={createNewChat}
            >
              <MessageSquarePlus className="size-6 text-silver" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Chat history"
              className="h-11 w-11"
              onClick={() => setHistoryOpen(true)}
            >
              <Menu className="size-6 text-silver" />
            </Button>
            <AppMenu 
              triggerIcon={<MoreVertical className="size-6 text-silver" />} 
              conversation={messages.length > 0 ? { messages, title: chatId, modelLabel: "Luna 5.6", onClear: () => setMessages([]), onDelete: () => deleteChat(chatId) } : undefined} 
              onSignOut={async () => {
                await signOut();
                await navigate({ to: "/login", replace: true });
              }}
            />
          </div>
        </div>
      </header>


      <FeatureMenu
        open={featuresOpen}
        onOpenChange={setFeaturesOpen}
        activeMode={activeMode}
        onSelectMode={handleModeChange}
      />



      <main className="relative z-10 flex flex-1 overflow-hidden">
        <aside className="hidden w-72 shrink-0 border-r border-border/40 bg-black/40 lg:block">
          <ChatDrawer chats={chats} activeId={chatId} onSelect={selectChat} onNew={createNewChat} onDelete={deleteChat} loading={historyLoading} />
        </aside>

        <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
          <SheetContent side="left" className="w-[85%] border-r border-border/40 bg-black p-0 sm:max-w-sm">
            <ChatDrawer chats={chats} activeId={chatId} onSelect={selectChat} onNew={createNewChat} onDelete={deleteChat} onClose={() => setHistoryOpen(false)} loading={historyLoading} />
          </SheetContent>
        </Sheet>

        <div className="relative flex flex-1 flex-col overflow-hidden">
          {currentModeConfig?.isPersona ? (
            <PersonaChat
              persona={activeMode as any}
              title={currentModeConfig.label}
              subtitle="Specialized AI Assistant"
              emptyTitle=""
              emptyDescription=""

              suggestions={SUGGESTIONS}
              placeholder={`Message ${currentModeConfig.label}...`}
              storageKey={`persona:${activeMode}`}
            />
          ) : activeMode === "live-voice" || activeMode === "live-camera" ? (
            <div className="absolute inset-0 z-50 bg-black">
              <LiveAssistant 
                withCamera={activeMode === "live-camera"} 
                onExit={() => setActiveMode("general")} 
              />
            </div>
          ) : (
            <>
          <Conversation className="flex-1 touch-pan-y pointer-events-auto overflow-x-hidden pb-[180px]">
            <ConversationContent className="mx-auto w-full max-w-3xl gap-6 overflow-x-hidden px-3 py-4 sm:px-4 md:px-6">
              {messages.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center p-6 text-center h-full min-h-[50vh]" />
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
                          onCopy={() => copyMessage(m)}
                        />

                      )}
                    </Message>
                  );
                })
              )}
            </ConversationContent>
            <ConversationScrollButton />
          </Conversation>

          <div
            className="sticky bottom-0 z-30 w-full bg-gradient-to-t from-black via-black/90 to-transparent px-3 pt-4 sm:px-4 md:px-6 transition-[padding] duration-200"
            style={{ 
              paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
              position: 'fixed',
              bottom: 0,
              left: 0,
              right: 0
            }}
            id="chat-composer-container"
          >
             <div className="mx-auto w-full max-w-4xl">
               <PromptInput 
                 onSubmit={(_, e) => { e.preventDefault(); submit(input); }} 
                 className={cn(
                   "rounded-[28px] border-neon/30 bg-black/40 backdrop-blur-md transition-all duration-300",
                   (dictation.state as string) === 'recording' && "border-destructive/50 ring-2 ring-destructive/20"
                 )}
               >
                 {(dictation.state as string) === 'recording' ? (
                   <div className="flex w-full items-center p-2">
                     <DictationBar 
                       state={dictation.state}
                       onCancel={dictation.cancel}
                       onStop={dictation.stop}
                       onSend={(text) => submit(text)}
                     />
                   </div>
                 ) : (
                   <>
                     <div className="flex w-full flex-col">
                       <AttachmentTray 
                         attachments={attachments} 
                         onRemove={removeAttachment} 
                         onRetry={retryAttachment} 
                       />
                       <div className="flex items-end gap-2 p-2">
                         <Button
                           type="button"
                           variant="ghost"
                           size="icon"
                           className="h-10 w-10 shrink-0 text-silver hover:text-white"
                           onClick={() => setFeaturesOpen(true)}
                         >
                           <Plus className="size-5" />
                         </Button>
                         
                         <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-10 w-10 shrink-0 text-silver hover:text-white"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <Paperclip className="size-5" />
                            <input
                              type="file"
                              ref={fileInputRef}
                              className="hidden"
                              multiple
                              onChange={(e) => {
                                if (e.target.files) addFiles(e.target.files);
                                e.target.value = "";
                              }}
                            />
                          </Button>

                         <PromptInputTextarea
                           ref={textareaRef}
                           value={input}
                           onChange={(e) => {
                             setInput(e.target.value);
                             if (!user && e.target.value.length > 0) {
                               void navigate({ to: "/login" });
                             }
                           }}
                           onFocus={() => {
                             if (!user) void navigate({ to: "/login" });
                           }}
                           placeholder="Message BQ Sqwad AI..."
                           className="min-h-[44px] max-h-[200px] flex-1 resize-none bg-transparent py-2.5 text-sm ring-0 focus-visible:ring-0"
                           onKeyDown={(e) => {
                             if (e.key === "Enter" && !e.shiftKey) {
                               e.preventDefault();
                               submit(input);
                             }
                           }}
                         />
                         
                         {input.trim() || readyParts.length > 0 ? (
                           <PromptInputSubmit 
                             className="h-10 w-10 shrink-0 rounded-full bg-neon text-black hover:bg-neon/90"
                           />
                         ) : (
                           <Button
                             type="button"
                             variant="ghost"
                             size="icon"
                             className="h-10 w-10 shrink-0 text-silver hover:text-white"
                             onClick={() => dictation.start()}
                           >
                             <Mic className="size-5" />
                           </Button>
                         )}
                       </div>
                     </div>
                   </>
                 )}
               </PromptInput>
                       level={dictation.level}
                       seconds={dictation.seconds}
                       language={dictation.language}
                       onLanguageChange={dictation.setLanguage}
                       onStop={dictation.stop}
                     />
                   </div>
                 ) : (
                   <>
                     <AttachmentTray
                       attachments={attachments}
                       onRemove={removeAttachment}
                       onRetry={retryAttachment}
                     />
                     <PromptInputTextarea
                       ref={textareaRef}
                       value={input}
                       onChange={e => setInput(e.target.value)}
                       placeholder="Message BQ Sqwad AI..."
                       rows={1}
                       className="min-h-[52px] max-h-[168px] overflow-y-auto break-words px-4 py-3 text-base sm:text-base"
                     />
                     <PromptInputFooter className="flex items-center justify-between px-3 pb-3">
                        <div className="flex items-center gap-1">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="h-10 w-10 text-silver hover:text-white" 
                            onClick={() => setFeaturesOpen(true)}
                          >
                            <Plus className="size-6" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="h-10 w-10 text-silver hover:text-white" 
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <Paperclip className="size-6" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="h-10 w-10 text-silver hover:text-white" 
                            onClick={() => dictation.start()}
                          >
                            <Mic className="size-6" />
                          </Button>
                        </div>
                        
                        {(dictation.state as string) !== 'idle' && (dictation.state as string) !== 'recording' && (
                          <div className="absolute left-0 right-0 bottom-full mb-2 px-3">
                            <DictationBar 
                              state={dictation.state}
                              level={dictation.level}
                              seconds={dictation.seconds}
                              language={dictation.language}
                              onLanguageChange={dictation.setLanguage}
                              onStop={dictation.stop}
                              onTranscribe={dictation.transcribe}
                              onDiscard={dictation.discard}
                            />
                          </div>
                        )}

                        <PromptInputSubmit
                          status={status}
                          disabled={
                            attachmentsUploading ||
                            (!input.trim() && attachments.length === 0 && !isBusy)
                          }
                          className="h-10 w-10"
                        />
                     </PromptInputFooter>
                   </>
                 )}
               </PromptInput>
             </div>

          </div>
          </>
          )}
        </div>
      </main>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,application/pdf,text/plain"
        className="hidden"
        onChange={e => { addFiles(e.target.files); e.target.value = ""; }}
      />
    </div>
  );
}
