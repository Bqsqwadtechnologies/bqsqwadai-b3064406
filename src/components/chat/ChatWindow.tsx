import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useComposerAttachments } from "@/hooks/use-composer-attachments";
import { AttachmentTray } from "@/components/chat/AttachmentTray";
import { DictationBar } from "@/components/chat/DictationBar";
import { VoiceVisualizer } from "@/components/chat/VoiceVisualizer";
import { PromptInput, PromptInputTextarea, PromptInputSubmit, PromptInputFooter } from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { Plus, Paperclip, Mic, Menu, MessageSquarePlus, Loader2, SquareIcon, Coins } from "lucide-react";
import { toast } from "sonner";
import { sanitizeChatMessages } from "@/lib/chat-attachments";
import { cn } from "@/lib/utils";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { useAuth } from "@/lib/auth-context";
import { promptSignIn } from "@/lib/sign-in-prompt";
import { useNavigate } from "@tanstack/react-router";
import { getFirebaseAuth } from "@/lib/firebase";
import { useCredits } from "@/lib/credits-context";
import { useDictation } from "@/hooks/use-dictation";
import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse, MessageToolbar } from "@/components/ai-elements/message";
import { AppMenu } from "@/components/AppMenu";
import { LogoMark } from "@/components/Logo";
import { ChatDrawer } from "@/components/chat/ChatDrawer";
import { GeneratedImage, toGeneratedImageState } from "@/components/chat/GeneratedImage";
import { GeneratedVideo, toGeneratedVideoState } from "@/components/chat/GeneratedVideo";


import { FeatureMenu } from "@/components/chat/FeatureMenu";
import {
  detectCallContact,
  runCallContact,
  callPickedContact,
} from "@/lib/capabilities/call-contact";
import { couldBeDeviceCommand } from "@/lib/device/gate";

async function idToken(): Promise<string> {
  const auth = getFirebaseAuth();
  const current = auth.currentUser;
  if (!current) throw new Error("You are signed out. Sign in again to use Main Chat.");
  // Let Firebase refresh expired tokens as needed. Forcing a network refresh
  // before every message made chat unnecessarily fragile on slow connections.
  return current.getIdToken();
}

async function fileBoxRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await idToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  if (!response.ok) {
    const body = await response.clone().json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || `File Box request failed (${response.status}).`);
  }
  return response;
}

async function saveChatFileToBox(file: File): Promise<{ id: string; title: string; fileName: string; mimeType: string; size: number; createdAt: string }> {
  if (!file.size || file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is empty or too large for File Box.`);
  const title = file.name.slice(0, 180);
  const fileName = file.name.slice(0, 160);
  const mimeType = file.type || "application/octet-stream";
  const slotResponse = await fileBoxRequest("/api/native/files?action=upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, fileName, contentType: mimeType, size: file.size }),
  });
  const slot = await slotResponse.json() as { id?: string };
  if (!slot.id) throw new Error("A secure File Box upload could not be prepared.");
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  const sha1 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  await fileBoxRequest(`/api/native/files?action=upload&id=${encodeURIComponent(slot.id)}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-BQ-Content-SHA1": sha1 },
    body: bytes,
  });
  await fileBoxRequest("/api/native/files?action=finalize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: slot.id }),
  });
  return { id: slot.id, title, fileName, mimeType, size: file.size, createdAt: new Date().toISOString() };
}

export function ChatWindow({ chatId }: { chatId: string }) {
  const { user, profile } = useAuth();
  const { total: creditTotal, refresh: refreshCredits } = useCredits();
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [chats, setChats] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  
  const {
    attachments,
    add: addFiles,
    remove: removeAttachment,
    retry: retryAttachment,
    readyParts,
    clear: clearAttachments,
  } = useComposerAttachments();

  const dictation = useDictation({
    manual: true,
    autoTranscribe: true,
    silenceThresholdMs: 1200,
    onTranscribed: (text) => {
      setInput((prev) => {
        const trimmedPrev = prev.trim();
        const next = trimmedPrev ? `${trimmedPrev} ${text}` : text;
        return next;
      });
      setIsTyping(true);
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          const len = textareaRef.current.value.length;
          textareaRef.current.setSelectionRange(len, len);
        }
      }, 50);
    },
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachmentSourceOpen, setAttachmentSourceOpen] = useState(false);
  const [fileBoxPickerOpen, setFileBoxPickerOpen] = useState(false);
  const [fileBoxItems, setFileBoxItems] = useState<Array<{id:string;title?:string;fileName?:string;mimeType?:string;size?:number;createdAt?:string}>>([]);
  const [fileBoxLoading, setFileBoxLoading] = useState(false);
  const [fileBoxUploadCount, setFileBoxUploadCount] = useState(0);

  useEffect(() => {
    if (!window.visualViewport) return;
    const viewport = window.visualViewport;
    const container = document.getElementById('chat-composer-container');
    if (!container) return;

    const handleViewportChange = () => {
      const windowHeight = window.innerHeight;
      const visualHeight = viewport.height;
      const offsetTop = viewport.offsetTop;
      // Distance from the bottom of the visual viewport to the bottom of the layout viewport.
      // This is the exact height of the on-screen keyboard / hidden bottom area.
      const keyboardHeight = Math.max(0, windowHeight - offsetTop - visualHeight);

      if (keyboardHeight > 60) {
        // Pin composer directly above the keyboard with no extra gap.
        container.style.transform = `translate3d(0, -${keyboardHeight}px, 0)`;
        container.style.paddingBottom = '0px';
      } else {
        container.style.transform = 'translate3d(0, 0, 0)';
        container.style.paddingBottom = '';
      }
    };

    viewport.addEventListener('resize', handleViewportChange);
    viewport.addEventListener('scroll', handleViewportChange);
    handleViewportChange();

    return () => {
      viewport.removeEventListener('resize', handleViewportChange);
      viewport.removeEventListener('scroll', handleViewportChange);
    };
  }, []);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: async () => {
          const token = await idToken();
          return {
            "Authorization": `Bearer ${token}`
          };
        },
        body: async () => ({
          chatId,
          userName: profile?.fullName ?? "",
        }),
      }),
    [chatId, profile?.fullName],
  );

  const { messages, setMessages, sendMessage, status, stop: stopChat, error } = useChat({
    id: chatId,
    transport,
    onFinish: () => {
      // Clear dictation state if it was waiting for transcription and refresh
      // the canonical server balance after the usage reservation settles.
      if (dictation.state === 'transcribing') {
        dictation.cancel();
      }
      void refreshCredits();
    },
    onError: (err) => {
      console.error("[ChatWindow] useChat error:", err);
      // A failed request may have reversed a reservation; re-read the real balance.
      void refreshCredits();
    }
  });

  // History must never overwrite a conversation that already has messages in
  // the UI — that was wiping freshly generated images/videos off the screen.
  const messagesRef = useRef<any[]>([]);
  useEffect(() => {
    messagesRef.current = messages as any[];
  }, [messages]);

  // RESTORATION: Load chat history on mount or when chatId changes
  useEffect(() => {
    let active = true;
    const loadHistory = async () => {
      const targetId = chatId || "default";
      
      // 1. First, try to load from local storage for instant UI (offline/fast startup)
      try {
        const stored = localStorage.getItem(`bq_chat_history_${targetId}`);
        if (active && stored && messagesRef.current.length === 0) {
          const parsed = sanitizeChatMessages<any>(JSON.parse(stored));
          if (parsed.length > 0) {
            setMessages(parsed);
          }
        }
      } catch (e) {
        console.warn("[ChatWindow] Local storage load failed:", e);
      }

      // 2. Then, for authenticated users, sync from Firestore
      if (user && targetId && targetId !== "new") {
        try {
          const token = await idToken();
          const { getMyChat } = await import("@/lib/chat.functions");
          const { chat } = await getMyChat({ data: { idToken: token, chatId: targetId } });
          
          if (active && chat?.messagesJson) {
            const parsed = sanitizeChatMessages<any>(JSON.parse(chat.messagesJson));
            if (parsed.length > 0) {
              // Only adopt the stored copy when it is not older/shorter than
              // what the user is already looking at.
              if (parsed.length >= messagesRef.current.length) setMessages(parsed);
              // Update local storage with the latest from server
              localStorage.setItem(`bq_chat_history_${targetId}`, chat.messagesJson);
            }
          }
        } catch (err) {
          console.error("[ChatWindow] Failed to load Firestore history:", err);
        }
      }
    };

    
    void loadHistory();

    // Also load chat list for the drawer
    const loadChatList = async () => {
      if (!user) return;
      setLoadingHistory(true);
      try {
        const token = await idToken();
        const { listMyChats } = await import("@/lib/chat.functions");
        const { chats: list } = await listMyChats({ data: { idToken: token } });
        if (active) setChats(list || []);
      } catch (err) {
        console.error("[ChatWindow] Failed to load chat list:", err);
      } finally {
        if (active) setLoadingHistory(false);
      }
    };
    
    void loadChatList();
    
    return () => { active = false; };
  }, [chatId, user, setMessages]);

  // Persist to local storage for instant guest/offline access
  useEffect(() => {
    const targetId = chatId || "default";
    if (messages.length > 0) {
      localStorage.setItem(`bq_chat_history_${targetId}`, JSON.stringify(messages));
      localStorage.setItem("bq_chat_last_activity", String(Date.now()));
      localStorage.setItem("bq_chat_active_id", targetId);
    }
  }, [messages, chatId]);

  // NOTE: the old 20-minute inactivity reset was removed. A conversation now
  // stays open until the user explicitly starts, switches or deletes a chat.

  const isBusy = status === "submitted" || status === "streaming";
  const [lastUserMessage, setLastUserMessage] = useState<string>("");

  const [callChoices, setCallChoices] = useState<Array<{ name: string; number: string }>>([]);

  const appendLocal = useCallback((role: "user" | "assistant", text: string) => {
    setMessages(prev => [
      ...prev,
      {
        id: `${role}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        role,
        content: text,
        parts: [{ type: "text", text }],
        createdAt: new Date(),
      } as any,
    ]);
  }, [setMessages]);

  const submit = useCallback(async (val: string) => {
    const text = val.trim();
    const currentAttachments = readyParts();
    if (!text && currentAttachments.length === 0) return;
    // Everything is visible to visitors, but the AI only works after sign-in.
    // The typed message stays in the box so nothing is lost.
    if (!user) { promptSignIn(); return; }

    // --- Capability layer (Stage 1: call_contact) -------------------------
    // Runs before the model so BQ Sqwad AI never claims an action the app did
    // not actually perform. Anything unrecognised falls straight through to
    // the existing AI chat pipeline, untouched.
    if (text && currentAttachments.length === 0) {
      const recentText = messages
        .slice(-4)
        .map(m => (m as any).content || (m.parts as any[] | undefined)?.find((p: any) => p.type === "text")?.text || "")
        .join(" ");
      const detection = detectCallContact(text, { recentText });
      if (detection.kind !== "none") {
        setInput("");
        setIsTyping(false);
        setCallChoices([]);
        appendLocal("user", text);
        if (detection.kind === "clarify") {
          appendLocal("assistant", detection.question);
          return;
        }
        const outcome = await runCallContact(detection.request);
        appendLocal("assistant", outcome.message);
        if (outcome.choices?.length) setCallChoices(outcome.choices);
        return;
      }

      // --- Phone/device commands ("torch on", "call mum", "open maps") ------
      // The fast local parser runs first; anything it does not recognise is
      // interpreted by Gemini (device-command receiver only) and then executed
      // by the Device Action Engine on this device. The reply is the REAL
      // outcome, never a guess from a chat model.
      // Typed chat NEVER waits on the interpreter: the zero-cost gate below
      // rejects ordinary sentences instantly ("Can you open a business account
      // for me?" → normal AI). Only a clear instruction loads the engine, and
      // even then only the instant local parser runs — no remote interpreter,
      // no timeout, no freeze.
      // Typed chat only runs a phone action when the user DELIBERATELY asks
      // for one with the "/phone" (or "/device") prefix. Everyday words like
      // "open", "call" or "text" always go straight to the AI.
      const commandMatch = /^\/(phone|device)\s+(.+)$/i.exec(text.trim());
      const commandText = commandMatch?.[2]?.trim() ?? "";
      const deviceOutcome =
        commandText && couldBeDeviceCommand(commandText)
          ? await import("@/lib/device/spoken").then((m) =>
              m.handleSpokenDeviceCommand(commandText, { allowRemoteInterpreter: false }),
            )
          : null;
      if (deviceOutcome) {
        setInput("");
        setIsTyping(false);
        appendLocal("user", text);
        appendLocal("assistant", deviceOutcome.spoken);
        return;
      }
    }



    
    // Optimistically update messages
    const messageId = `msg_${Date.now()}`;
    // AI SDK v5 file-part shape — required so the model actually receives the
    // image/PDF and so the bubble can render it back.
    const fileParts = currentAttachments.map((p) => ({
      type: "file" as const,
      mediaType: p.contentType,
      filename: p.name,
      url: p.url,
    }));

    setLastUserMessage(text);
    setInput(""); 
    setIsTyping(false);
    clearAttachments();

    try {
      // Ensure the UI has a chance to update (clear input) before the async request
      await new Promise(resolve => setTimeout(resolve, 0));

      await sendMessage({ id: messageId, text, files: fileParts } as any);

    } catch (err: any) {
      console.error("[ChatWindow] Send failed:", err);
      // Restore input if it failed so user doesn't lose their work
      setInput(text);
      
      if (!error) {
        const offline = typeof navigator !== "undefined" && !navigator.onLine;
        const networkFailure = offline || (err instanceof TypeError && /fetch|network|connection/i.test(err.message));
        const friendlyMessage = networkFailure
          ? "You're offline or your connection is unstable. Check your internet connection and try again."
          : "BQ Sqwad AI couldn't complete that request. Please try again.";
        setMessages(prev => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            role: 'assistant',
            content: friendlyMessage,
            parts: [{ type: 'text', text: friendlyMessage }]
          } as any
        ]);
      }
    }
  }, [sendMessage, readyParts, clearAttachments, setMessages, error, user]);

  const chatTheme = (profile as any)?.theme ?? {};
  const chatWallpaper = typeof chatTheme.wallpaper === "string" && chatTheme.wallpaper.startsWith("https://") ? chatTheme.wallpaper : null;
  const wallpaperOpacity = Number.isFinite(Number(chatTheme.opacity)) ? Math.min(1, Math.max(0.05, Number(chatTheme.opacity))) : 0.62;
  const wallpaperBrightness = Number.isFinite(Number(chatTheme.brightness)) ? Math.min(2, Math.max(0.1, Number(chatTheme.brightness))) : 1;
  const wallpaperBlur = Number.isFinite(Number(chatTheme.blur)) ? Math.min(20, Math.max(0, Number(chatTheme.blur))) : 0;
  const wallpaperOverlay = Number.isFinite(Number(chatTheme.overlay)) ? Math.min(1, Math.max(0, Number(chatTheme.overlay))) : 0.25;

  return (
    <div className="relative isolate flex h-dvh flex-col overflow-hidden bg-black text-white">
      {chatWallpaper && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0" style={{ backgroundImage: `url("${chatWallpaper.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}")`, backgroundSize: "cover", backgroundPosition: "center", opacity: wallpaperOpacity, filter: `brightness(${wallpaperBrightness}) blur(${wallpaperBlur}px)`, transform: wallpaperBlur > 0 ? "scale(1.04)" : undefined }} />}
      {chatWallpaper && wallpaperOverlay > 0 && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 bg-black" style={{ opacity: wallpaperOverlay }} />}
      <header className="relative z-10 flex h-16 items-center justify-between border-b border-white/10 bg-black/60 px-4 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setHistoryOpen(true)} className="h-10 w-10 text-silver hover:text-white">
            <Menu className="size-5" />
          </Button>
          <div className="flex items-center gap-3">
            <LogoMark size="sm" />
            <h2 className="font-display text-lg font-black tracking-tight text-white uppercase sm:text-xl flex items-center gap-1.5">
              <span>BQ</span>
              <span className="text-gradient">Sqwad AI</span>
            </h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void navigate({ to: "/credits" })}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-950/50 px-3 text-xs font-semibold text-blue-100 transition hover:bg-blue-900/60"
            title="Open credit balance and purchase history"
            aria-label={creditTotal === null ? "Credit balance is loading" : `Credit balance: ${creditTotal} credits. Open Credits.`}
          >
            <Coins className="size-4" />
            <span>{creditTotal === null ? "Balance…" : `${creditTotal.toLocaleString("en-US", { maximumFractionDigits: 2 })} credits`}</span>
          </button>
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={() => {
              const newId = crypto.randomUUID();
              void navigate({ to: "/chat", search: { c: newId } });
            }} 
            className="h-10 w-10 text-silver hover:text-white"
            title="New Chat"
          >
            <MessageSquarePlus className="size-5" />
          </Button>


          <AppMenu conversation={{
            messages,
            title: "General Chat",
            modelLabel: "BQ Sqwad AI",
            onClear: () => setMessages([]),
            onDelete: () => setMessages([]),
          }} />
        </div>
      </header>

      <Conversation className="relative z-10 flex-1">
        <ConversationContent>
          {messages.length === 0 && (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center h-full min-h-[50vh]">
              <div className="mb-6 flex items-center justify-center">
                <LogoMark size="xl" />
              </div>
              <h1 className="mb-3 text-3xl font-black tracking-tight text-white uppercase sm:text-4xl flex items-center gap-2">
                <span>BQ</span>
                <span className="text-gradient">Sqwad AI</span>
              </h1>
              <p className="max-w-xs text-sm font-medium text-white/60 sm:text-base whitespace-pre-wrap">
                {"How can I help you today?"}
              </p>
            </div>
          )}
          {messages.map((m, index) => {
            const textContent = (m as any).content || m.parts?.find(p => p.type === 'text')?.text || '';
            const isAssistant = m.role === 'assistant';
            const parts = (m.parts ?? []) as any[];

            // Live image-generation tool parts (this turn). Matched loosely so a
            // renamed/dynamic tool part still renders a picture instead of text.
            const imageToolParts = parts.filter((p) => {
              const name = String(p.toolName ?? p.type ?? "");
              if (!name.includes("generate_image") && !name.includes("image_generation")) return false;
              return true;
            });
            // … and images persisted with the saved assistant message.
            const savedImageParts = isAssistant
              ? parts.filter(
                  (p) =>
                    p.type === "file" &&
                    String(p.mediaType ?? p.data?.contentType ?? "").startsWith("image/") &&
                    typeof (p.url ?? p.data?.url) === "string" &&
                    !String(p.url ?? p.data?.url).startsWith("["),
                )
              : [];
            // Older app messages stored generated media only in imageUrl. Adapt
            // that legacy field to the standard file-part shape at render time.
            const legacyImageUrl = (m as any).imageUrl;
            const savedImages = isAssistant && typeof legacyImageUrl === "string" &&
              /^https:\/\//i.test(legacyImageUrl) &&
              !savedImageParts.some((p) => String(p.url ?? p.data?.url ?? "") === legacyImageUrl)
              ? [...savedImageParts, { type: "file", mediaType: "image/png", url: legacyImageUrl, filename: "Generated image.png" }]
              : savedImageParts;
            // Live video-generation tool parts (this turn) …
            const videoToolParts = parts.filter(
              (p) =>
                p.type === "tool-generate_video" ||
                (p.type === "dynamic-tool" && p.toolName === "generate_video"),
            );
            // … and videos persisted with the saved assistant message.
            const savedVideos = isAssistant
              ? parts.filter(
                  (p) =>
                    p.type === "file" &&
                    String(p.mediaType ?? p.data?.contentType ?? "").startsWith("video/") &&
                    typeof (p.url ?? p.data?.url) === "string",
                )
              : [];
            // Last-resort safety net: if a picture only ever arrived as a link
            // inside the reply text, show the real image instead of a bare URL.
            const knownImageUrls = new Set<string>([
              ...imageToolParts.map((p: any) => String(p.output?.url ?? p.result?.url ?? "")),
              ...savedImages.map((p: any) => String(p.url ?? p.data?.url ?? "")),
            ]);
            const matchedUrls = isAssistant
              ? String(textContent).match(/(https?:\/\/[^\s)"']+|\/api\/file\/[^\s)"']+)/g) ?? []
              : [];
            const textImageUrls = Array.from(new Set(matchedUrls)).filter(
              (u) =>
                (u.includes("/api/file/") || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(u)) &&
                !knownImageUrls.has(u) &&
                !/\.(mp4|webm|mov)(\?|$)/i.test(u),
            );
            const displayText = textImageUrls
              .reduce((acc, u) => acc.split(`(${u})`).join("").split(u).join(""), String(textContent))
              .replace(/!\[[^\]]*\]\(\s*\)/g, "")
              .trim();
            const fileAttachments = parts
              .filter((p) => p.type === 'file' && !savedImages.includes(p) && !savedVideos.includes(p))
              .map((p: any) => p.data ?? { name: p.filename ?? 'file', contentType: p.mediaType, url: p.url });



            return (
              <Message key={m.id} from={m.role} data-from={m.role} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                <MessageContent attachments={fileAttachments}>
                  <div className="whitespace-pre-wrap text-white text-base leading-relaxed opacity-100 visible">
                    {isAssistant ? displayText : textContent}
                  </div>
                  {imageToolParts.map((p, i) => (
                    <GeneratedImage
                      key={`gen-${m.id}-${i}`}
                      {...toGeneratedImageState(p)}
                      messageId={m.id}
                      chatId={chatId}
                    />
                  ))}
                  {savedImages.map((p, i) => (
                    <GeneratedImage
                      key={`saved-${m.id}-${i}`}
                      status="ready"
                      url={p.url ?? p.data?.url}
                      prompt={p.filename ?? p.data?.name}
                      messageId={m.id}
                      chatId={chatId}
                    />
                  ))}
                  {textImageUrls.map((u, i) => (
                    <GeneratedImage
                      key={`texturl-${m.id}-${i}`}
                      status="ready"
                      url={u}
                      messageId={m.id}
                      chatId={chatId}
                    />
                  ))}

                  {videoToolParts.map((p, i) => (
                    <GeneratedVideo key={`vid-${m.id}-${i}`} {...toGeneratedVideoState(p)} />
                  ))}
                  {savedVideos.map((p, i) => (
                    <GeneratedVideo
                      key={`savedvid-${m.id}-${i}`}
                      status="ready"
                      url={p.url ?? p.data?.url}
                      prompt={p.filename ?? p.data?.name}
                    />
                  ))}

                </MessageContent>
                {isAssistant && textContent && (
                  <MessageToolbar 
                    messageId={m.id}
                    chatId={chatId}
                    content={textContent}
                  />
                )}
              </Message>
            );
          })}

          {((status as string) === "submitted" || (status as string) === "loading" || status === "streaming" && !messages.some(m => m.role === 'assistant' && ((m as any).content || m.parts?.some(p => p.type === 'text')))) && (
            <Message from="assistant" data-from="assistant">
              <MessageContent>
                <div className="flex items-center gap-3 py-2" role="status" aria-live="polite">
                  <span className="inline-flex animate-[spin_2.4s_linear_infinite] motion-reduce:animate-none">
                    <LogoMark size="sm" />
                  </span>
                  <span className="text-sm text-muted-foreground">BQ Sqwad AI is thinking…</span>
                </div>
              </MessageContent>
            </Message>
          )}
          {error && (
            <div className="mx-auto my-4 w-full max-w-md rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-center backdrop-blur-md shadow-2xl">
              <p className="text-base font-bold text-white mb-2">
                Unable to reach BQ Sqwad AI
              </p>
              <p className="text-sm font-medium text-silver mb-6">
                {typeof navigator !== "undefined" && !navigator.onLine
                  ? "You're offline. Reconnect to the internet and try again."
                  : error.message.includes("402") || /insufficient credits|not enough credits/i.test(error.message)
                  ? "You have run out of credits. Please top up to continue."
                  : error.message.includes("401") || /SIGN_IN_REQUIRED|please sign in|signed out|session has expired/i.test(error.message)
                  ? "Your session has expired. Please sign in again."
                  : "Something went wrong while generating your response. Please try again."}
              </p>
              <div className="flex flex-col gap-3">
                <Button 
                  variant="default" 
                  className="w-full bg-white text-black hover:bg-silver font-black uppercase tracking-widest"
                  onClick={() => {
                    // Try to resend the last user message
                    const lastUserMsg = messages.filter(m => m.role === 'user').pop();
                    if (lastUserMsg) {
                      const text = lastUserMsg.parts?.map(p => p.type === 'text' ? (p as any).text : '').join('').trim();
                      if (text) submit(text);
                    }
                  }}
                >
                  Try Again
                </Button>
                {error.message.includes("402") && (
                  <Button 
                    variant="outline" 
                    className="w-full border-white/20 text-white hover:bg-white/10 font-black uppercase tracking-widest"
                    onClick={() => navigate({ to: "/pricing" })}
                  >
                    View Pricing
                  </Button>
                )}
              </div>
            </div>
          )}
          {callChoices.length > 0 && (
            <div className="mx-auto my-2 w-full max-w-md rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="mb-3 text-sm font-bold text-white">Which contact should I call?</p>
              <div className="flex flex-col gap-2">
                {callChoices.map((choice) => (
                  <Button
                    key={`${choice.name}-${choice.number}`}
                    variant="outline"
                    className="w-full justify-between border-white/20 text-white hover:bg-white/10"
                    onClick={async () => {
                      setCallChoices([]);
                      const outcome = await callPickedContact(choice);
                      appendLocal("assistant", outcome.message);
                    }}
                  >
                    <span className="font-bold">{choice.name}</span>
                    <span className="text-xs text-silver">{choice.number}</span>
                  </Button>
                ))}
                <Button
                  variant="ghost"
                  className="w-full text-silver hover:text-white"
                  onClick={() => {
                    setCallChoices([]);
                    appendLocal("assistant", "No call was placed.");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {/* Spacer for the fixed composer plus safe-area so the last message stays visible */}
          <div className="h-[calc(96px+env(safe-area-inset-bottom,0px))] w-full shrink-0" />
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="z-40 w-full bg-black/95 px-2 pt-2 transition-transform duration-200 ease-out fixed left-0 right-0 bottom-0 border-t border-white/5 pb-[max(0.5rem,env(safe-area-inset-bottom))] will-change-transform" id="chat-composer-container">
        <div className="relative mx-auto w-full max-w-4xl pointer-events-auto">
          <div className="absolute -top-14 right-2 sm:right-4 z-50">
            <Button 
              type="button" 
              variant="ghost" 
              size="icon" 
              className="h-10 w-10 rounded-full border-2 border-white/20 bg-black/60 text-white shadow-xl hover:bg-white/10 hover:border-white/30 backdrop-blur-md transition-all active:scale-90 pointer-events-auto" 
              onClick={() => setFeaturesOpen(true)}
            >
              <Plus className="size-6" strokeWidth={3} />
            </Button>
          </div>

          <PromptInput 
            onSubmit={async (msg, e) => { 
              e.preventDefault();
              if (msg.text.trim() || readyParts().length > 0) {
                await submit(msg.text);
              }
            }}
            className={cn(
              "rounded-[28px] border-[3px] border-primary/60 bg-black shadow-lg transition-all duration-300 ring-1 ring-white/10 w-full overflow-hidden relative", 
              (dictation.state as string) === 'recording' && "border-destructive/80 ring-2 ring-destructive/20"
            )}
          >
            <div className="flex w-full flex-col relative z-50 pointer-events-auto bg-black rounded-[28px]">
              {/* Attachment Tray now sits above the input grid */}
              <AttachmentTray attachments={attachments} onRemove={removeAttachment} onRetry={retryAttachment} className="pb-2 border-b border-white/5" />
              {fileBoxUploadCount > 0 && (
                <div role="status" aria-live="polite" className="px-3 py-1.5 text-xs text-primary">
                  {fileBoxUploadCount} file{fileBoxUploadCount === 1 ? "" : "s"} visible above · saving to File Box…
                </div>
              )}
              
              <div className="flex items-end w-full px-2 py-1 gap-1 min-h-[50px] pointer-events-auto">
                <div className="flex flex-col items-center gap-1 shrink-0 w-11 pb-1">
                  <Button 
                    type="button" 
                    variant="ghost" 
                    size="icon" 
                    className={cn(
                      "h-10 w-10 text-silver hover:text-white transition-colors",
                      (dictation.state as string) === "recording" && "text-destructive"
                    )} 
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (dictation.state === "recording") {
                        dictation.stop();
                      } else {
                        try {
                          await dictation.start();
                        } catch (e) {
                          console.error("Mic start failed", e);
                        }
                      }
                    }}
                  >
                    <Mic className="size-6" />
                  </Button>
                  
                  <input type="file" ref={fileInputRef} className="hidden" multiple onChange={async (e) => {
                    const selected = Array.from(e.currentTarget.files ?? []);
                    e.currentTarget.value = "";
                    if (!selected.length) return;
                    // Show files in the composer immediately; File Box upload happens in the background.
                    addFiles(selected);
                    setAttachmentSourceOpen(false);
                    setFileBoxUploadCount((count) => count + selected.length);
                    let failed = 0;
                    const saved: Array<{id:string;title:string;fileName:string;mimeType:string;size:number;createdAt:string}> = [];
                    for (const file of selected) {
                      try {
                        saved.push(await saveChatFileToBox(file));
                        setFileBoxItems((current) => [
                          ...saved.filter((item) => !current.some((existing) => existing.id === item.id)),
                          ...current.filter((existing) => !saved.some((item) => item.id === existing.id)),
                        ]);
                      } catch (error) {
                        failed++;
                        console.error("File Box upload failed", file.name, error);
                      } finally {
                        setFileBoxUploadCount((count) => Math.max(0, count - 1));
                      }
                    }
                    // Refresh from the canonical API after finalization so the picker reflects
                    // server metadata immediately instead of waiting for a later screen reload.
                    try {
                      const response = await fileBoxRequest("/api/native/files");
                      const data = await response.json() as { items?: Array<{id:string;title?:string;fileName?:string;mimeType?:string;size?:number;createdAt?:string}> };
                      if (Array.isArray(data.items)) setFileBoxItems(data.items);
                    } catch (error) {
                      console.warn("Could not refresh File Box after upload", error);
                    }
                    if (failed === 0) toast.success("File(s) attached to chat and saved to File Box.");
                    else toast.error(`${failed} file(s) could not be saved to File Box. They remain attached to this message.`);
                  }} />
                  <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-silver hover:text-white" onClick={(e) => { e.stopPropagation(); setAttachmentSourceOpen(true); }}>
                    <Paperclip className="size-6" />
                  </Button>
                </div>

                <div className="relative flex-1 min-w-0 max-w-full py-1 px-1">
                  {(dictation.state as string) === 'recording' ? (
                    <div className="flex w-full items-center px-2 min-h-[48px] bg-black/40 rounded-2xl">
                      <VoiceVisualizer level={dictation.level} active={true} className="h-8 flex-1" />
                      <div className="ml-2 text-xs font-bold text-destructive/80 tabular-nums w-12">
                        {Math.floor(dictation.seconds / 60)}:{ (dictation.seconds % 60).toString().padStart(2, '0') }
                      </div>
                    </div>
                  ) : (dictation.state as string) === 'transcribing' ? (
                    <div className="flex w-full items-center px-2 gap-2 text-silver/60 animate-pulse min-h-[48px] bg-black/40 rounded-2xl">
                      <Loader2 className="size-4 animate-spin" />
                      <span className="text-sm font-medium">Processing speech...</span>
                    </div>
                  ) : (
                    <PromptInputTextarea
                      ref={textareaRef}
                      value={input}
                      onChange={(e) => {
                        const val = e.target.value;
                        setInput(val);
                        setIsTyping(val.length > 0);
                      }}
                      onFocus={() => { 
                        // Ensure focus is kept and keyboard stays up
                      }}
                      autoFocus
                      placeholder="Message BQ Sqwad AI..."
                      className="w-full max-w-full bg-transparent px-2 py-2 text-[0.95rem] font-bold text-white placeholder:text-silver/60 resize-none border-none focus:ring-0 leading-normal max-h-[140px] overflow-y-auto overflow-x-hidden scrollbar-hide whitespace-pre-wrap break-words pointer-events-auto"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          if (input.trim() || readyParts().length > 0) {
                            submit(input);
                          }
                        }
                      }}
                    />
                  )}
                </div>

                <div className="flex items-center justify-center shrink-0 w-11 pb-1 relative z-50 pointer-events-auto">
                  {isBusy ? (
                    <Button 
                      type="button" 
                      variant="ghost" 
                      size="icon" 
                      onClick={(e) => {
                        e.stopPropagation();
                        stopChat();
                        setInput(prev => prev);
                      }}
                      className="h-10 w-10 text-white hover:bg-white/10 active:scale-90 transition-all pointer-events-auto"
                    >
                      <SquareIcon className="size-6 fill-white" />
                    </Button>
                  ) : (isTyping || readyParts().length > 0) ? (
                    <PromptInputSubmit 
                      className="h-9 w-9 rounded-full relative z-50 pointer-events-auto cursor-pointer opacity-100 scale-100 transition-all duration-200" 
                    />
                  ) : (
                    <button 
                      type="button"
                      disabled
                      className="h-9 w-9 rounded-full opacity-30 grayscale pointer-events-none flex items-center justify-center bg-white/10" 
                    >
                      <Plus className="size-5 text-white/40" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </PromptInput>
        </div>
      </div>

      {attachmentSourceOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="attachment-source-title">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-background p-5 shadow-2xl">
            <h2 id="attachment-source-title" className="text-lg font-semibold">Add an attachment</h2>
            <p className="text-sm text-muted-foreground">Choose a saved File Box item or select a file from your device. New device attachments are saved to your account File Box for reuse.</p>
            <Button className="w-full" onClick={() => { setAttachmentSourceOpen(false); fileInputRef.current?.click(); }}>From device</Button>
            <Button variant="outline" className="w-full" onClick={async () => {
              setFileBoxLoading(true);
              setFileBoxPickerOpen(true);
              try {
                const response = await fileBoxRequest("/api/native/files");
                const data = await response.json() as { items?: typeof fileBoxItems };
                setFileBoxItems(Array.isArray(data.items) ? data.items : []);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not load your File Box.");
                setFileBoxItems([]);
              } finally {
                setFileBoxLoading(false);
                setAttachmentSourceOpen(false);
              }
            }}>From File Box</Button>
            <Button variant="ghost" className="w-full" onClick={() => setAttachmentSourceOpen(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {fileBoxPickerOpen && (
        <div className="fixed inset-0 z-[121] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="filebox-picker-title">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-background p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h2 id="filebox-picker-title" className="text-lg font-semibold">Choose from File Box</h2>
              <Button variant="ghost" size="sm" onClick={() => setFileBoxPickerOpen(false)}>Close</Button>
            </div>
            {fileBoxLoading ? <p className="text-sm text-muted-foreground">Loading saved files…</p> : fileBoxItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">Your File Box is empty. Attach a file from your device in chat to save it here.</p>
            ) : (
              <div className="max-h-[55vh] space-y-2 overflow-y-auto">
                {fileBoxItems.map((item) => (
                  <button key={item.id} type="button" className="flex w-full items-center justify-between gap-3 rounded-xl border border-border p-3 text-left hover:bg-muted/50" onClick={async () => {
                    try {
                      const response = await fileBoxRequest(`/api/native/files?action=download&id=${encodeURIComponent(item.id)}`);
                      const blob = await response.blob();
                      const file = new File([blob], item.fileName || item.title || "bq-file", { type: item.mimeType || blob.type || "application/octet-stream" });
                      addFiles([file]);
                      setFileBoxPickerOpen(false);
                      toast.success("Added the saved file to your chat composer.");
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Could not open that File Box item.");
                    }
                  }}>
                    <span className="min-w-0"><span className="block truncate text-sm font-medium">{item.fileName || item.title || "Saved file"}</span><span className="block text-xs text-muted-foreground">{item.mimeType || "File"} · {Math.max(0, Number(item.size || 0))} bytes</span></span>
                    <span className="shrink-0 text-sm text-primary">Use</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ChatDrawer 
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        chats={chats}
        activeId={chatId}
        onSelect={(id) => {
          void navigate({ to: "/chat", search: { c: id } });
          setHistoryOpen(false);
        }}
        onNew={() => {
          const newId = crypto.randomUUID();
          void navigate({ to: "/chat", search: { c: newId } });
          setHistoryOpen(false);
        }}
        onDelete={async (id) => {
          if (!user) return;
          try {
            const token = await idToken();
            const { deleteMyChat } = await import("@/lib/chat.functions");
            await deleteMyChat({ data: { idToken: token, chatId: id } });
            setChats(prev => prev.filter(c => c.id !== id));
            toast.success("Chat deleted");
            if (chatId === id) {
              const nextId = crypto.randomUUID();
              void navigate({ to: "/chat", search: { c: nextId } });
            }
          } catch (err) {
            toast.error("Failed to delete chat");
          }
        }}
        loading={loadingHistory}
      />

      <FeatureMenu
        open={featuresOpen}
        onOpenChange={setFeaturesOpen}
        activeMode="general"
        onSelectMode={(mode) => {
          if (mode === 'live-voice') navigate({ to: '/voice' });
          if (mode === 'live-camera') navigate({ to: '/camera' });
          if (mode === 'lifematters') navigate({ to: '/lifematters' });
          if (mode === 'companion') navigate({ to: '/companion' });
        }}
      />
    </div>
  );
}
