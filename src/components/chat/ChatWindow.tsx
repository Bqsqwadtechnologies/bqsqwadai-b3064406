import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { AppMenu } from "@/components/AppMenu";
import { LogoMark } from "@/components/Logo";
import { ModuleTiles } from "@/components/chat/ModuleTiles";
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
  const { profile } = useAuth();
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
          // Local context so the assistant can greet by time of day.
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
    onError: (error) => {
      const message = error.message || "";
      if (/\b(credit|credits|usage limit|allowance)\b/i.test(message)) {
        openUpgrade(message);
        return;
      }
      toast.error(
        message || "BQ Sqwad AI could not complete that request. Please try again.",
        {
          action: {
            label: "Retry",
            onClick: () => {
              if (chat.messages.length > 0) {
                // Manually reload by sending the last user message again
                const lastUser = [...chat.messages].reverse().find((m) => m.role === "user");
                if (lastUser) {
                  const textPart = lastUser.parts?.find((p) => p.type === "text") as { text: string } | undefined;
                  if (textPart) void chat.sendMessage({ text: textPart.text });
                }
              }
            },
          },
        },
      );
    },
    onFinish: () => {
      void refreshCredits();
      void refreshChats();
    },
  });

  const { messages, sendMessage, setMessages, status, stop } = chat;
  const { isMuted, toggleMute, isCameraOn, toggleCamera } = useLive();
  

  // Account Isolation: Clear state and messages if the UID changes
  useEffect(() => {
    if (profile?.uid) {
      // Clear any previous user's chat ID and messages to prevent isolation errors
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
    setAiAge(
      formatAiAge(getAiBirthday(profile?.createdAt ? new Date(profile.createdAt) : undefined)),
    );
  }, [profile?.createdAt]);

  const refreshChats = useCallback(async () => {
    if (!profile?.uid) return;
    try {
      const token = await idToken();
      const { chats: list } = await listMyChats({ data: { idToken: token } });
      setChats(list as ChatSummary[]);
    } catch {
      /* history is optional; chatting still works */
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
  // Voice reads the answer out loud while it streams in (opt-in, remembered).
  const { readAloud, toggleReadAloud } = useReadAloud(messages, status === "streaming");

  // Watchdog: if the model never starts answering, stop waiting instead of
  // spinning forever.
  useEffect(() => {
    if (status !== "submitted") return;
    const timer = window.setTimeout(() => {
      stop();
      toast.error("The AI is taking too long to respond. Please try again.");
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [status, stop]);

  useEffect(() => {
    if (!isBusy) textareaRef.current?.focus();
  }, [chatId, isBusy]);

  // Safety net: persist locally-known messages if the server-side save is
  // unavailable. Runs only after streaming has finished so it never competes
  // with the response, and it does not re-list history (onFinish already does).
  useEffect(() => {
    if (isBusy || messages.length === 0 || activeChatIdRef.current !== chatId) return;
    const snapshot = JSON.stringify(messages);
    if (savedRef.current === snapshot) return;
    savedRef.current = snapshot;
    void (async () => {
      try {
        const token = await idToken();
        // Strict guard: ensure we are still on the same chat before saving
        if (activeChatIdRef.current === chatId) {
          await saveMyChat({ data: { idToken: token, chatId, messagesJson: snapshot } });
        }
      } catch {
        /* ignore */
      }
    })();
  }, [messages, isBusy, chatId]);

  const submit = useCallback(
    (text: string) => {
      const value = text.trim();
      if ((!value && files.length === 0) || isBusy || (status as string) === "streaming") return;
      // Anonymous analytics only: counts and flags, never message content.
      if (messages.length === 0) trackEvent("chat_started", { surface: "chat" });
      trackEvent("message_sent", {
        surface: "chat",
        has_attachments: files.length > 0,
        length_bucket: value.length > 4000 ? "long" : value.length > 400 ? "medium" : "short",
      });
      // Free chat guard: prompt upgrade before spending a paid credit.
      if (!ensureFreeChat()) return;
      // Cost protection: an unusually large message costs noticeably more, so
      // say so once instead of silently spending credits.
      if (value.length > 16_000) {
        toast.info("That's a very large message — it will use more AI Credits than usual.");
      }
      // One orchestration decision for every surface: device action, another
      // division, or the model.
      // Recent turns give the classifier context ("Who is Daddy?" → "Call him").
      const recentText = messages
        .slice(-4)
        .flatMap((m) =>
          (m.parts ?? []).map((part) =>
            part.type === "text" ? (part as { text: string }).text : "",
          ),
        )
        .join(" ");
      const plan = orchestrate(value, "chat", {
        hasAttachments: files.length > 0,
        recentText,
      });
      if (plan.kind !== "model") {
        lastRequestIdRef.current = plan.id;
        setInput("");
        let part: any;
        
        switch (plan.kind) {
          case "device":
            part = { type: "data-deviceAction", data: { intents: plan.intents } };
            break;
          case "clarify":
            part = { type: "text", text: plan.question };
            break;
          case "task":
            void sendMessage({ text: plan.objective });
            textareaRef.current?.focus();
            return;
          case "research":
            void sendMessage({ text: plan.question, deep: true } as any);
            textareaRef.current?.focus();
            return;
          case "image":
            void sendMessage({ text: plan.text });
            textareaRef.current?.focus();
            return;
          case "video":
            void sendMessage({ text: plan.text });
            textareaRef.current?.focus();
            return;
          case "cartoon":
            void navigate({ to: "/animation", search: { prompt: plan.text } });
            textareaRef.current?.focus();
            return;
          case "document":
            void sendMessage({ text: plan.text });
            textareaRef.current?.focus();
            return;
          default:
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

      lastRequestIdRef.current = plan.id;
      setInput("");
      const attached = files;
      setFiles([]);
      
      const messageId = `u_${Date.now().toString(36)}`;
      const turnKey = `turn_${chatId}_${messageId}`;

      if (attached.length === 0) {
        void sendMessage(
          { text: value },
          { body: { idempotencyKey: turnKey, requestId: plan.id } }
        );
      } else {
        void (async () => {
          try {
            const fileParts = await Promise.all(
              attached.map(async (file) => {
                const dataUrl = await readAsDataUrl(file);
                return {
                  name: file.name,
                  contentType: file.type || "application/octet-stream",
                  url: dataUrl,
                  size: file.size,
                };
              }),
            );
            
            const analysisToast = toast.loading(`Analyzing ${attached.length} file(s)...`);
            
            // Multimodal Integrity: Attachments are passed in the request body
            // and the UI reflects them by adding them to the local messages state.
            await sendMessage(
              { text: value || "Please analyze the attached content." },
              { 
                body: { 
                  attachments: fileParts,
                  idempotencyKey: turnKey,
                  requestId: plan.id
                } 
              }
            );
            
            // Ensure the UI message actually has the parts locally too
            setMessages(prev => {
              const last = prev[prev.length - 1];
              if (last && last.role === 'user') {
                last.parts = [
                  ...(last.parts ?? []),
                  ...fileParts.map(fp => ({ type: 'file', data: fp }))
                ] as any;
              }
              return [...prev];
            });

            toast.dismiss(analysisToast);
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not attach those files.");
          }
        })();
      }
      textareaRef.current?.focus();
    },
    [files, isBusy, messages, sendMessage, setMessages, ensureFreeChat],
  );

  // Chat dictation is fully manual: record → stop → convert to text → edit →
  // send. Nothing is transcribed on silence and nothing is ever auto-sent.
  const dictation = useDictation({
    manual: true,
    onTranscribed: (text) => {
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      textareaRef.current?.focus();
    },
    onError: (message) => toast.error(message),
  });

  const addFiles = useCallback((incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    const accepted: File[] = [];
    for (const file of Array.from(incoming)) {
      if (file.size > 20 * 1024 * 1024) {
        toast.error(`${file.name} is larger than 20MB.`);
        continue;
      }
      accepted.push(file);
    }
    if (accepted.length === 0) return;
    setFiles((prev) => [...prev, ...accepted].slice(0, 10));
  }, []);

  const startNewChat = () => {
    savedRef.current = "";
    setInitialMessages([]);
    setChatId(newChatId());
    setInput("");
    setHistoryOpen(false);
  };

  const openChat = async (id: string) => {
    setHistoryOpen(false);
    if (id === chatId) return;
    try {
      const token = await idToken();
      const { chat } = await getMyChat({ data: { idToken: token, chatId: id } });
      const loaded = chat ? (JSON.parse(chat.messagesJson) as UIMessage[]) : [];
      savedRef.current = JSON.stringify(loaded);
      setInitialMessages(Array.isArray(loaded) ? loaded : []);
      setChatId(id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("permission") || msg.includes("403")) {
        toast.error("You don't have permission to view this chat.");
      } else {
        toast.error("Could not open that conversation.");
      }
    }
  };

  const removeChat = async (id: string) => {
    try {
      const token = await idToken();
      await deleteMyChat({ data: { idToken: token, chatId: id } });
      setChats((prev) => prev.filter((c) => c.id !== id));
      if (id === chatId) startNewChat();
      toast.success("Conversation deleted.");
    } catch {
      toast.error("Could not delete that conversation.");
    }
  };

  const togglePin = async (chat: ChatSummary) => {
    try {
      const token = await idToken();
      await updateMyChat({ data: { idToken: token, chatId: chat.id, pinned: !chat.pinned } });
      await refreshChats();
    } catch {
      toast.error("Could not update that conversation.");
    }
  };

  const commitRename = async (id: string) => {
    const title = renameValue.trim();
    setRenaming(null);
    if (!title) return;
    try {
      const token = await idToken();
      await updateMyChat({ data: { idToken: token, chatId: id, title } });
      await refreshChats();
    } catch {
      toast.error("Could not rename that conversation.");
    }
  };

  const visibleChats = chats.filter((c) => {
    if (c.archived) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return c.title.toLowerCase().includes(q) || c.preview.toLowerCase().includes(q);
  });

  return (
    <div
      className="relative flex h-full min-h-0 w-full flex-col overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        addFiles(e.dataTransfer.files);
      }}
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
      {theme.overlay > 0 && (
        <div className="absolute inset-0 pointer-events-none z-0" style={{ 
          backgroundColor: theme.id === 'light' ? 'white' : 'black',
          opacity: theme.overlay
        }} />
      )}
      <div className="relative z-10 flex h-full flex-col">

      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-neon/60 bg-background/80 text-sm text-neon">
          Drop files to attach them
        </div>
      )}

      {/* Top bar: left menu (new chat / history / profile) + right three-dot menu */}
      <header className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Chat menu">
              <Menu className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            <DropdownMenuLabel>Chats</DropdownMenuLabel>
            <DropdownMenuItem onSelect={startNewChat}>New chat</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setHistoryOpen(true)}>Chat history</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setWorkspacesOpen(true)}>Workspaces</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/profile">Profile</Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <LogoMark size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">BQ Sqwad AI</p>
          <p className="truncate text-xs text-muted-foreground">
            {aiAge ? `Today I am ${aiAge}.` : "The AI that grows with you."}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label="New chat" onClick={startNewChat}>
          <MessageSquarePlus className="size-5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={readAloud ? "Turn voice reading off" : "Read answers out loud"}
          aria-pressed={readAloud}
          onClick={toggleReadAloud}
          className={readAloud ? "text-neon" : undefined}
        >
          {readAloud ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
        </Button>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Button
            variant="hero"
            size="sm"
            className="h-9 gap-2 px-3 sm:px-4"
            onClick={() => {
              setLiveOpen(true);
              void startLive();
            }}
          >
            <Zap className="size-4 fill-current" />
            <span className="hidden sm:inline">Go Live</span>
          </Button>
          <AppMenu
            conversation={{
              messages,
              title: chats.find((c) => c.id === chatId)?.title ?? "BQ Sqwad AI conversation",
              modelLabel: "BQ Sqwad AI",
              onClear: startNewChat,
              onDelete: () => void removeChat(chatId),
            }}
          />
        </div>
      </header>

      {liveOpen && <LiveWindow onClose={() => setLiveOpen(false)} />}

      {/* Workspaces drawer — keeps the module tiles out of the chat area */}
      <Sheet open={workspacesOpen} onOpenChange={setWorkspacesOpen}>
        <SheetContent side="left" className="flex w-[90vw] max-w-md flex-col gap-4 overflow-y-auto">
          <SheetHeader className="p-0">
            <SheetTitle>Workspaces</SheetTitle>
          </SheetHeader>
          <ModuleTiles />
        </SheetContent>
      </Sheet>

      {/* Chat history drawer */}
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="left" className="flex w-[86vw] max-w-sm flex-col p-0">
          <SheetHeader className="border-b border-border/60 p-4">
            <SheetTitle>Chat history</SheetTitle>
          </SheetHeader>
          <div className="space-y-3 border-b border-border/60 p-3">
            <Button variant="hero" className="w-full" onClick={startNewChat}>
              <MessageSquarePlus className="mr-2 size-4" />
              New chat
            </Button>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search chats"
                className="pl-9"
                aria-label="Search conversations"
              />
            </div>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {historyLoading && (
              <p className="px-2 py-3 text-xs text-muted-foreground">Loading history...</p>
            )}
            {!historyLoading && visibleChats.length === 0 && (
              <p className="px-2 py-3 text-xs text-muted-foreground">No saved conversations yet.</p>
            )}
            {visibleChats.map((chat) => (
              <div
                key={chat.id}
                className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${
                  chat.id === chatId ? "bg-neon/10 text-foreground" : "hover:bg-secondary/60"
                }`}
              >
                {renaming === chat.id ? (
                  <>
                    <Input
                      autoFocus
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void commitRename(chat.id);
                        if (e.key === "Escape") setRenaming(null);
                      }}
                      className="h-8 text-xs"
                      aria-label="Conversation title"
                    />
                    <button
                      type="button"
                      aria-label="Save title"
                      className="p-1 text-neon"
                      onClick={() => void commitRename(chat.id)}
                    >
                      <Check className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Cancel rename"
                      className="p-1 text-muted-foreground"
                      onClick={() => setRenaming(null)}
                    >
                      <X className="size-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void openChat(chat.id)}
                      className="flex-1 truncate text-left text-xs"
                      title={chat.title}
                    >
                      {chat.pinned && <Pin className="mr-1 inline size-3 text-neon" />}
                      {chat.title}
                    </button>
                    <button
                      type="button"
                      aria-label={chat.pinned ? "Unpin conversation" : "Pin conversation"}
                      className="p-1 text-muted-foreground transition-colors hover:text-neon"
                      onClick={() => void togglePin(chat)}
                    >
                      <Pin className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Rename conversation"
                      className="p-1 text-muted-foreground transition-colors hover:text-neon"
                      onClick={() => {
                        setRenaming(chat.id);
                        setRenameValue(chat.title);
                      }}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      className="p-1 text-muted-foreground transition-colors hover:text-destructive"
                      onClick={() => void removeChat(chat.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="mx-auto w-full max-w-none px-1 sm:px-4">
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<LogoMark size="md" className="animate-float" />}
              title={
                profile?.fullName
                  ? `Hello ${profile.fullName.split(" ")[0]} 👋`
                  : "Start chatting with your AI"
              }
              description="Ask anything — study help, writing, code, planning or translation."
            >
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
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
            messages.map((message) => (
              <Message key={message.id} from={message.role}>
                <MessageContent>
                  {message.parts.map((part, i) => {
                    if (part.type === "text") {
                      return <MessageResponse key={i}>{part.text}</MessageResponse>;
                    }
                    if (part.type === "file") {
                      const file = part as unknown as {
                        filename?: string;
                        mediaType?: string;
                        url?: string;
                      };
                      if (file.mediaType?.startsWith("image/") && file.url) {
                        return (
                          <img
                            key={i}
                            src={file.url}
                            alt={file.filename ?? "Attached image"}
                            className="max-h-72 w-auto rounded-lg border border-border/60"
                          />
                        );
                      }
                      return (
                        <p
                          key={i}
                          className="inline-flex items-center gap-2 rounded-lg border border-border/60 px-2 py-1 text-xs text-muted-foreground"
                        >
                          <Paperclip className="size-3.5" />
                          {file.filename ?? "Attachment"}
                        </p>
                      );
                    }
                    if (part.type === "tool-generateImage") {
                      const toolPart = part as unknown as {
                        state?: string;
                        input?: { prompt?: string };
                        output?: {
                          url?: string;
                          prompt?: string;
                          fileName?: string;
                          error?: string;
                        };
                      };
                      if (toolPart.state === "output-available" && toolPart.output) {
                        if (toolPart.output.error) {
                          return (
                            <p key={i} className="text-sm text-destructive">
                              Image generation failed: {toolPart.output.error}
                            </p>
                          );
                        }
                        if (toolPart.output.url) {
                          return (
                            <figure key={i} className="space-y-2">
                              <img
                                src={toolPart.output.url}
                                alt={toolPart.output.prompt ?? "Generated image"}
                                className="max-h-96 w-auto rounded-xl border border-border/60"
                              />
                              <figcaption className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                <a
                                  href={
                                    toolPart.output.url.startsWith("/api/file/")
                                      ? `${toolPart.output.url}${toolPart.output.url.includes("?") ? "&" : "?"}dl=1`
                                      : toolPart.output.url
                                  }
                                  download={toolPart.output.fileName}
                                  className="inline-flex items-center gap-1 text-neon hover:underline"
                                >
                                  <Download className="size-3.5" /> Download
                                </a>
                                <button
                                  type="button"
                                  className="hover:text-foreground"
                                  onClick={() => {
                                    void navigator.clipboard.writeText(
                                      toolPart.output?.prompt ?? "",
                                    );
                                    toast.success("Prompt copied");
                                  }}
                                >
                                  Copy prompt
                                </button>
                              </figcaption>
                            </figure>
                          );
                        }
                      }
                      return (
                        <Shimmer key={i}>
                          {`Creating your image${
                            toolPart.input?.prompt ? `: ${toolPart.input.prompt}` : ""
                          }...`}
                        </Shimmer>
                      );
                    }
                    if (part.type === "tool-webSearch") {
                      const toolPart = part as unknown as {
                        state?: string;
                        input?: { query?: string };
                        output?: WebSearchOutput;
                      };
                      if (toolPart.state === "output-available" && toolPart.output) {
                        return <SearchSources key={i} output={toolPart.output} />;
                      }
                      return (
                        <Shimmer key={i}>
                          {`🔎 Checking the latest information${
                            toolPart.input?.query ? ` for "${toolPart.input.query}"` : ""
                          }...`}
                        </Shimmer>
                      );
                    }
                    // Device actions: the model proposes, the device decides.
                    if (part.type === "tool-deviceAction") {
                      const toolPart = part as unknown as {
                        state?: string;
                        input?: { intent?: string };
                        output?: { intent?: DeviceIntent; status?: string; intents?: DeviceIntent[] };
                      };
                      if (toolPart.state === "call") {
                        return <Shimmer key={i}>Preparing device action...</Shimmer>;
                      }
                      if (toolPart.output?.status === "AWAITING_CONFIRMATION" && toolPart.output.intents) {
                        return <DeviceActionSequence key={i} intents={toolPart.output.intents} />;
                      }
                      if (toolPart.state === "output-available" && toolPart.output?.intent) {
                        return (
                          <DeviceActionCard key={i} intent={toolPart.output.intent} autoRun />
                        );
                      }
                      return <Shimmer key={i}>Checking what your device allows...</Shimmer>;
                    }
                    if (part.type === "data-deviceAction") {
                      const dataPart = part as unknown as {
                        data?: { intent?: DeviceIntent; intents?: DeviceIntent[] };
                      };
                      const intents = dataPart.data?.intents ?? [];
                      if (intents.length > 0) {
                        return <DeviceActionSequence key={i} intents={intents} />;
                      }
                      if (dataPart.data?.intent) {
                        return <DeviceActionCard key={i} intent={dataPart.data.intent} autoRun />;
                      }
                      return null;
                    }
                    if (part.type === "data-requestRoute") {
                      const dataPart = part as unknown as { data?: { route?: RequestRoute } };
                      if (dataPart.data?.route) {
                        return <RequestRouteCard key={i} route={dataPart.data.route} />;
                      }
                      return null;
                    }
                    return null;
                  })}
                  {message.role === "user" && (message.parts ?? []).some(p => p.type === "file") && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {message.parts
                        ?.filter(p => p.type === "file")
                        .map((p: any, idx) => {
                          const isImage = p.mediaType?.startsWith("image/");
                          if (isImage && p.url) {
                            return (
                              <div key={idx} className="relative aspect-video w-32 overflow-hidden rounded-lg border border-border/60 bg-muted/20">
                                <img src={p.url} alt="Attached image" className="size-full object-cover" />
                              </div>
                            );
                          }
                          return (
                            <div key={idx} className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-1.5 text-xs">
                              <Paperclip className="size-3" />
                              <span className="max-w-[120px] truncate">{p.filename || "Attached file"}</span>
                            </div>
                          );
                        })}
                    </div>
                  )}
                  <MessageToolbar
                    onReport={
                      message.role === "assistant"
                        ? () => {
                            const reason = prompt("Why are you reporting this response?");
                            if (!reason) return;
                            void (async () => {
                              try {
                                const token = await idToken();
                                const res = await fetch("/api/public/report", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    messageId: message.id,
                                    chatId,
                                    userId: profile?.uid,
                                    reason,
                                    content: (message as any).content || "",
                                  }),
                                });
                                if (res.ok) toast.success("Response reported. Thank you.");
                                else toast.error("Could not report response.");
                              } catch {
                                toast.error("Could not report response.");
                              }
                            })();
                          }
                        : undefined
                    }
                  />
                </MessageContent>
              </Message>
            ))

          )}
          {status === "submitted" && (
            <Message from="assistant">
              <MessageContent>
                <Shimmer>
                  {messages.length > 0 && messages[messages.length - 1].role === "user" && 
                   messages[messages.length - 1].parts?.some(p => p.type === "file") 
                   ? "📄 Analyzing your content..." : "✨ Working on your answer..."}
                </Shimmer>
              </MessageContent>
            </Message>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      {/* Dominant composer + the only two sections allowed beneath it */}
      <div className="border-t border-border/60 px-3 pb-3 pt-3">
        {files.length > 0 && (
          <div className="mx-auto mb-2 flex w-full max-w-none flex-wrap gap-2">
            {files.map((file, index) => (
              <span
                key={`${file.name}-${index}`}
                className="inline-flex max-w-full items-center gap-2 rounded-full border border-neon/40 bg-neon/10 px-3 py-1 text-xs"
              >
                <Paperclip className="size-3 shrink-0" />
                <span className="truncate">{file.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* One wide container holds text, upload, voice, camera and send */}
        <div className="mx-auto w-full max-w-none">
          <PromptInput
            className="w-full min-w-0 rounded-[28px] border-neon/25 shadow-[0_0_40px_-18px_var(--neon,theme(colors.sky.400))]"
            onSubmit={(_, event) => {
              event.preventDefault();
              submit(input);
            }}
          >
            <PromptInputTextarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Message BQ Sqwad AI — ask anything, attach files, or talk to it live…"
              className="max-h-56 min-h-[52px] text-base sm:min-h-[60px] sm:text-lg"
            />
            <PromptInputFooter className="justify-between gap-1 py-1">
              <PromptInputTools>
                {/* Inside the box, bottom-left: file upload */}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Upload photos, PDFs or other files"
                  title="Upload photos, PDFs or files"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip className="size-4" />
                </Button>
                {dictation.state === "idle" || dictation.state === "recorded" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={
                      dictation.state === "recorded" ? "Record again" : "Dictate your message"
                    }
                    title={
                      dictation.state === "recorded"
                        ? "Record again"
                        : "Record a message, then convert it to text"
                    }
                    onClick={() => {
                      dictation.discard();
                      void dictation.start();
                    }}
                  >
                    <Mic className="size-4" />
                  </Button>
                ) : dictation.state === "recording" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Stop dictation"
                    title="Stop recording"
                    onClick={dictation.stop}
                    className="text-neon"
                  >
                    <MicOff className="size-4" />
                  </Button>
                ) : (
                  <Button type="button" variant="ghost" size="sm" disabled className="text-neon">
                    {dictation.state === "transcribing" ? (
                      <Mic className="size-4 animate-pulse" />
                    ) : (
                      <MicOff className="size-4" />
                    )}
                  </Button>
                )}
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
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Voice-to-text and text-to-voice translator"
                  title="Voice ↔ text translator"
                  onClick={() => void navigate({ to: "/translator" })}
                >
                  <Languages className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Open the AI Live Camera"
                  title="AI Live Camera"
                  onClick={() => void navigate({ to: "/camera" })}
                >
                  <Camera className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Open Animation Studio"
                  title="Animation Studio"
                  onClick={() => void navigate({ to: "/animation" })}
                >
                  <Clapperboard className="size-4" />
                </Button>
              </PromptInputTools>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={cn(
                      "size-8 rounded-full transition-all duration-200",
                      isMuted ? "text-destructive bg-destructive/10" : "text-muted-foreground hover:bg-muted"
                    )}
                    onClick={toggleMute}
                    title={isMuted ? "Unmute Microphone" : "Mute Microphone"}
                  >
                    {isMuted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={cn(
                      "size-8 rounded-full transition-all duration-200",
                      isCameraOn ? "text-neon bg-neon/10" : "text-muted-foreground hover:bg-muted"
                    )}
                    onClick={toggleCamera}
                    title={isCameraOn ? "Turn Camera Off" : "Turn Camera On"}
                  >
                    {isCameraOn ? <Video className="size-4" /> : <VideoOff className="size-4" />}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-8 rounded-full text-muted-foreground hover:bg-muted"
                    onClick={() => startLive()}
                    title="Start Live Interaction"
                  >
                    <Wifi className="size-4" />
                  </Button>
                </div>
                <div className="flex items-center gap-1 border-l border-border/40 pl-1">
                  {status === "error" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      title="Retry"
                      onClick={() => void reload()}
                    >
                      <RefreshCcw className="size-4" />
                    </Button>
                  )}
                  <PromptInputSubmit
                    status={status}
                    onClick={isBusy ? () => void stop() : undefined}
                    disabled={!input.trim() && files.length === 0 && !isBusy}
                  />
                </div>
              </div>
            </PromptInputFooter>
          </PromptInput>
        </div>

        <div className="mx-auto mt-2 w-full max-w-none">
          <button
            type="button"
            onClick={() => setExploreOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border/60 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
            aria-expanded={exploreOpen}
          >
            <Sparkle className="size-3.5" />
            {exploreOpen ? "Hide AI features" : "More / Explore AI"}
          </button>
          {exploreOpen && (
            <div className="mt-2 max-h-[38vh] overflow-y-auto rounded-2xl border border-border/60 bg-card/40 p-3">
              <ModuleTiles />
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,.doc,.docx,.txt,.csv,.md,audio/*,video/*"
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
    </div>
      </div>
  );
}
