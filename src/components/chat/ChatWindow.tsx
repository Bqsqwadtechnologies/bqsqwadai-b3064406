import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mic, Menu, X, Plus, File, Trash2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { AppMenu } from "@/components/AppMenu";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import { promptSignIn } from "@/lib/sign-in-prompt";
import { useNavigate } from "@tanstack/react-router";
import { ChatComposerExtras, useSelectedModelKey } from "@/components/chat/ChatComposerExtras";
import { FeatureMenu } from "@/components/chat/FeatureMenu";
import type { AiMode } from "@/lib/modes";
import type { PlusAction } from "@/components/chat/PlusAttachmentMenu";
import { PlusAttachmentMenu } from "@/components/chat/PlusAttachmentMenu";
import { PromptInput, PromptInputTextarea, PromptInputSubmit } from "@/components/ai-elements/prompt-input";
import { Conversation, ConversationContent, ConversationEmptyState } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse, MessageToolbar } from "@/components/ai-elements/message";
import { LogoMark } from "@/components/Logo";
import { BqLoader, BqStreamText } from "@/components/BqLoader";
import { GeneratedFileCard } from "@/components/chat/GeneratedFileCard";
import { AddToProjectDialog } from "@/components/chat/AddToProjectDialog";
import { Button } from "@/components/ui/button";
import { DictationBar } from "@/components/chat/DictationBar";
import { SecretChatSaveDialog } from "@/components/chat/SecretChatSaveDialog";
import { useDictation } from "@/hooks/use-dictation";
import { useElapsed } from "@/hooks/useElapsed";
import { useComposerAttachments } from "@/hooks/use-composer-attachments";
import { useCredits } from "@/lib/credits-context";
import { generateStudioImage } from "@/lib/studio.functions";

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Sign in required");
  return current.getIdToken();
}

export function ChatWindow({ chatId }: { chatId: string }) {
  const { user, profile } = useAuth();
  const { openUpgrade, refresh } = useCredits();
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [generatedImages, setGeneratedImages] = useState<Array<{ id: string; title: string; url: string; fileName: string }>>([]);
  const [imageGenerating, setImageGenerating] = useState(false);
  const [dictationError, setDictationError] = useState<string | null>(null);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<AiMode>("general");
  const [titleOverride, setTitleOverride] = useState<string | null>(null);
  const [secretOpen, setSecretOpen] = useState(false);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [showCodronHint, setShowCodronHint] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const attachments = useComposerAttachments();
  const { selectedModelKey, setSelectedModel } = useSelectedModelKey("bq-7-star");

  const transport = useMemo(
    () => new DefaultChatTransport({
      api: "/api/chat",
      headers: async () => ({ Authorization: `Bearer ${await idToken()}` }),
      body: async () => ({ chatId, userName: profile?.fullName ?? "", modelKey: selectedModelKey, mode: activeMode }),
    }),
    [chatId, profile?.fullName, selectedModelKey, activeMode],
  );

  const { messages, sendMessage, status, setMessages, regenerate } = useChat({
    id: chatId,
    transport,
    onError: (error) => {
      const message = error instanceof Error ? error.message : "The AI request failed. Please try again.";
      const normalized = message.toLowerCase();
      const outOfCredits =
        (normalized.includes("insufficient") && normalized.includes("credit")) ||
        normalized.includes("insufficient_credits") ||
        normalized.includes("out of credits") ||
        normalized.includes("no credits remaining") ||
        normalized.includes("credit balance is too low") ||
        normalized.includes("credits_exhausted") ||
        (normalized.includes("402") && normalized.includes("credit"));
      if (outOfCredits) {
        void refresh();
        openUpgrade("You’re out of credits. Please buy credits to continue using BQ Sqwad AI.");
        toast.error("You’re out of credits. Open the credit store to continue.");
        return;
      }
      toast.error(message.slice(0, 240));
    },
    onData: (part: any) => {
      if (part?.type === "data-taskStarted" && typeof part.data?.startedAt === "number") {
        setTaskStartedAt(part.data.startedAt);
        setTaskPhase("Preparing response");
      } else if (part?.type === "data-phase" && typeof part.data?.label === "string") {
        setTaskPhase(part.data.label);
      } else if (part?.type === "data-taskEnded") {
        setTaskStartedAt(null);
        setTaskPhase("Preparing response");
      }
    },
  });
  const isBusy = status === "submitted" || status === "streaming";
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const [savedChats, setSavedChats] = useState<Array<{ id: string; title: string; updatedAt?: string }>>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Restore the selected conversation from the authenticated, UID-scoped
  // history endpoint. File parts remain intact across refresh and reopening.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setHistoryLoading(true);
    const restore = async () => {
      const token = await idToken();
      const [listResponse, detailResponse] = await Promise.all([
        fetch("/api/native/chats?limit=40", {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        }),
        fetch(`/api/native/chats?chatId=${encodeURIComponent(chatId)}`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        }),
      ]);
      if (listResponse.ok) {
        const payload = await listResponse.json().catch(() => ({})) as { chats?: Array<{ id?: string; title?: string; updatedAt?: string }> };
        if (!cancelled) setSavedChats((payload.chats ?? []).filter((chat) => typeof chat.id === "string").map((chat) => ({
          id: chat.id!,
          title: chat.title || "New chat",
          updatedAt: chat.updatedAt,
        })));
      }
      if (detailResponse.ok) {
        const payload = await detailResponse.json().catch(() => ({})) as { chat?: { messagesJson?: string; title?: string } };
        let restored: unknown = [];
        try { restored = typeof payload.chat?.messagesJson === "string" ? JSON.parse(payload.chat.messagesJson) : []; } catch { restored = []; }
        if (!cancelled && messagesRef.current.length === 0 && Array.isArray(restored)) {
          setMessages(restored as typeof messages);
          if (payload.chat?.title && payload.chat.title !== "New chat") setTitleOverride(payload.chat.title);
        }
      } else if (detailResponse.status !== 404 && !cancelled) {
        toast.error("Could not restore this conversation. Your saved history is still available.");
      }
    };
    void restore().catch((error) => {
      if (!cancelled) toast.error(error instanceof Error ? error.message : "Could not load chat history.");
    }).finally(() => {
      if (!cancelled) setHistoryLoading(false);
    });
    return () => { cancelled = true; };
  }, [chatId, user?.uid, setMessages]);
  const [taskStartedAt, setTaskStartedAt] = useState<number | null>(null);
  const [taskPhase, setTaskPhase] = useState("Preparing response");
  const elapsed = useElapsed(taskStartedAt ?? Date.now(), isBusy ? undefined : (taskStartedAt ?? Date.now()));
  useEffect(() => {
    if (isBusy) setTaskStartedAt((current) => current ?? Date.now());
    else setTaskStartedAt(null);
  }, [isBusy]);
  const conversationTitle = useMemo(() => {
    const firstUserMessage = messages.find((message) => message.role === "user");
    const text = firstUserMessage?.parts
      ?.filter((part) => part.type === "text")
      .map((part) => (part as { text: string }).text)
      .join(" ")
      .trim();
    return titleOverride || (text ? text.slice(0, 72) : "New chat");
  }, [messages, titleOverride]);

  useEffect(() => {
    if (messages.length === 0) return;
    const key = `bq-codron-hint:${chatId}`;
    try {
      if (localStorage.getItem(key) === "1") return;
      localStorage.setItem(key, "1");
    } catch {
      /* private mode */
    }
    setShowCodronHint(true);
  }, [chatId, messages.length]);

  const removeConversation = useCallback(async (startNew: boolean) => {
    if (!user) { promptSignIn(); return; }
    try {
      const token = await idToken();
      const response = await fetch(`/api/native/chats?chatId=${encodeURIComponent(chatId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
      if (!response.ok) throw new Error("Could not delete this conversation.");
      setMessages([]);
      if (startNew) {
        await navigate({ to: "/chat", search: { c: crypto.randomUUID() } });
      }
      toast.success(startNew ? "Conversation deleted." : "Conversation cleared.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update this conversation.");
    }
  }, [chatId, navigate, setMessages, user]);
  const renameConversation = useCallback(async (nextTitle: string) => {
    if (!user) { promptSignIn(); return; }
    try {
      const token = await idToken();
      const response = await fetch("/api/native/chats", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ chatId, title: nextTitle }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not rename this conversation.");
      setTitleOverride(nextTitle);
      toast.success("Conversation renamed.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not rename this conversation.");
    }
  }, [chatId, user]);
  const appendTranscript = useCallback((text: string) => {
    setInput((current) => [current.trim(), text.trim()].filter(Boolean).join(current.trim() ? " " : ""));
    setDictationError(null);
  }, []);
  const sendTranscript = useCallback(async (text: string) => {
    if (!user) { promptSignIn(); return; }
    const combined = [input.trim(), text.trim()].filter(Boolean).join(" ");
    if (!combined || isBusy || attachments.uploading || attachments.failed) return;
    setInput("");
    const files = attachments.readyParts().map((file) => ({ type: "file" as const, url: file.url, mediaType: file.contentType, filename: file.name }));
    await sendMessage({ text: combined, files } as any);
    attachments.clear();
  }, [input, isBusy, sendMessage, user, attachments]);
  const dictation = useDictation({
    manual: false,
    autoTranscribe: true,
    onTranscribed: appendTranscript,
    onSend: sendTranscript,
    onError: setDictationError,
  });

  const submit = async () => {
    const text = input.trim();
    if ((!text && attachments.attachments.length === 0) || isBusy || imageGenerating) return;
    if (!user) { promptSignIn(); return; }
    if (attachments.uploading || attachments.failed) { toast.error("Wait for attachments to finish or remove the failed file."); return; }

    // Use the authenticated Studio server function so image generation shares
    // the existing plan checks, measured credit settlement and Firebase storage.
    const isImageRequest = /^Create an image:/i.test(text);
    const imagePrompt = text.replace(/^Create an image:\s*/i, "").trim();
    if (isImageRequest) {
      if (imagePrompt.length < 3) {
        toast.error("Describe the image you want to create first.");
        return;
      }
      setImageGenerating(true);
      setInput("");
      try {
        const result = await generateStudioImage({
          data: { idToken: await idToken(), prompt: imagePrompt, quality: "standard", attachments: [] },
        });
        setGeneratedImages((current) => [
          { id: result.id, title: result.title, url: result.url, fileName: result.fileName },
          ...current,
        ]);
        void refresh();
        toast.success("Your image is ready in this conversation.");
      } catch (error) {
        setInput(text);
        toast.error(error instanceof Error ? error.message : "Image generation failed. Please try again.");
      } finally {
        setImageGenerating(false);
      }
      return;
    }

    setInput("");
    const files = attachments.readyParts().map((file) => ({ type: "file" as const, url: file.url, mediaType: file.contentType, filename: file.name }));
    await sendMessage({ text, files } as any);
    attachments.clear();
  };

  const handlePlusAction = (action: PlusAction) => {
    if (action === "camera") cameraInputRef.current?.click();
    else if (action === "photos") photoInputRef.current?.click();
    else if (action === "files") fileInputRef.current?.click();
    else if (action === "connectors") void navigate({ to: "/connectors" as any });
    else if (action === "create_image") setInput((value) => `${value}${value ? "\\n" : ""}Create an image: `);
    else if (action === "create_file") setInput((value) => `${value}${value ? "\\n" : ""}Create a file: `);
  };

  return (
    <div className="relative isolate flex h-dvh flex-col bg-transparent">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border/60 px-1.5 sm:px-3">
        <Button type="button" variant="ghost" size="icon" aria-label={drawerOpen ? "Close navigation" : "Open navigation"} onClick={() => setDrawerOpen((open) => !open)} className="size-10 shrink-0 rounded-xl">{drawerOpen ? <X className="size-5" /> : <Menu className="size-5" />}</Button>
        <LogoMark className="size-6" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">BQ Sqwad AI</p>
          <p className="truncate text-xs text-muted-foreground">Main chat</p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="New chat" onClick={() => void navigate({ to: "/chat", search: { c: crypto.randomUUID() } })} className="size-10 shrink-0 rounded-xl">
          <Plus className="size-3.5" />
        </Button>
        <AppMenu
          conversation={{
            messages,
            title: conversationTitle,
            modelLabel: selectedModelKey,
            onClear: () => void removeConversation(false),
            onDelete: () => void removeConversation(true),
            onRename: (nextTitle) => void renameConversation(nextTitle),
            onAddToProject: () => setProjectDialogOpen(true),
            onAddToSecretChat: () => setSecretOpen(true),
          }}
        />
      </header>

      {dictation.state === "idle" && drawerOpen && (
        <>
          <button type="button" aria-label="Close navigation overlay" className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]" onClick={() => setDrawerOpen(false)} />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-[min(19rem,86vw)] flex-col border-r border-border/70 bg-background/95 p-3 shadow-2xl backdrop-blur-2xl">
            <div className="flex h-11 items-center justify-between border-b border-border/60 px-1 pb-2"><div className="flex items-center gap-2"><LogoMark className="size-6" /><span className="text-sm font-semibold">BQ Sqwad AI</span></div><Button type="button" variant="ghost" size="icon" aria-label="Close menu" onClick={() => setDrawerOpen(false)} className="size-9 rounded-lg"><X className="size-5" /></Button></div>
            <Button type="button" className="mt-3 h-11 w-full justify-start gap-2 rounded-xl" onClick={() => { setDrawerOpen(false); void navigate({ to: "/chat", search: { c: crypto.randomUUID() } }); }}><Plus className="size-4" /> New chat</Button>
            <nav className="mt-3 flex-1 space-y-1 overflow-y-auto text-sm">{[
              ["/chat", "Main chat"], ["/tasks", "My tasks"], ["/teams", "Teams"], ["/studio", "Workspace / Studio"], ["/organization", "Organization AI"], ["/secret-chats", "Secret Chats"], ["/connectors", "Connectors"], ["/credits", "Balance & Credits"], ["/settings", "Settings"], ["/profile", "Account"],
            ].map(([to, label]) => <button key={to} type="button" className="flex h-10 w-full items-center rounded-lg px-3 text-left text-foreground/90 transition hover:bg-muted" onClick={() => { setDrawerOpen(false); void navigate({ to: to as any }); }}>{label}</button>)}</nav>
            <div className="mt-3 border-t border-border/60 pt-3">
              <div className="mb-2 flex items-center justify-between px-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recent chats</span>
                {historyLoading && <span className="text-[10px] text-muted-foreground">Loading…</span>}
              </div>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {savedChats.length === 0 && !historyLoading ? (
                  <p className="px-2 py-2 text-xs text-muted-foreground">No saved conversations yet.</p>
                ) : savedChats.map((chat) => (
                  <button key={chat.id} type="button"
                    className={`flex h-9 w-full items-center truncate rounded-lg px-2 text-left text-xs transition hover:bg-muted ${chat.id === chatId ? "bg-muted font-medium" : "text-foreground/80"}`}
                    onClick={() => { setDrawerOpen(false); void navigate({ to: "/chat", search: { c: chat.id } }); }}>
                    <span className="truncate">{chat.title}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="border-t border-border/60 px-2 pt-3 text-xs text-muted-foreground">BQ Sqwad Technologies</div>
          </aside>
        </>
      )}

      {showCodronHint && (
        <p className="border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
          For more efficient code, try BQ-Codron.
          <button type="button" className="ml-2 underline" onClick={() => setShowCodronHint(false)}>Dismiss</button>
        </p>
      )}

      <Conversation className="flex-1">
        <ConversationContent className="space-y-4 p-4">
          <section className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-2xl px-4 py-5 text-center" aria-label="Explore AI features">
            <LogoMark className="size-12" />
            <div className="space-y-1">
              <h2 className="text-base font-semibold tracking-tight">More AI features, at your fingertips</h2>
              <p className="text-xs text-muted-foreground">Explore the tools built into BQ Sqwad AI.</p>
            </div>
            <button
              type="button"
              onClick={() => setFeaturesOpen(true)}
              className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Explore AI features
            </button>
          </section>
          {messages.length === 0 ? (
            <ConversationEmptyState title="Start a conversation" description="Choose a model under the box, then ask anything." />
          ) : messages.map((m) => {
            const text = (m.parts as any[] | undefined)?.filter((part) => part.type === "text").map((part) => part.text).join("") || (m as any).content || "";
            const isLiveAssistant = status === "streaming" && m.role === "assistant" && m.id === [...messages].reverse().find((item) => item.role === "assistant")?.id;
            return (
              <Message key={m.id} from={m.role}>
                <MessageContent>
                  {text && (m.role === "assistant" ? (
                    <BqStreamText text={text} streaming={isLiveAssistant} phase={`${taskPhase}${isBusy ? ` · ${elapsed}` : ""}`}>
                      <MessageResponse>{text}</MessageResponse>
                    </BqStreamText>
                  ) : (
                    <MessageResponse>{text}</MessageResponse>
                  ))}
                  {(m.parts as any[] | undefined)?.filter((part) => part.type === "file").map((part, index) => (
                    <GeneratedFileCard key={String(part.url || part.filename || index)} part={part} />
                  ))}
                </MessageContent>
                {m.role === "assistant" && text.trim() ? (
                  <MessageToolbar chatId={chatId} messageId={m.id} content={text} disabled={isBusy} onRegenerate={() => { void regenerate(); }} />
                ) : null}
              </Message>
            );
          })}
          {generatedImages.map((image) => (
            <article key={image.id} className="mx-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
              <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">Generated image</p>
                  <p className="truncate text-xs text-muted-foreground">{image.title || image.fileName}</p>
                </div>
                <a href={image.url} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-medium text-primary underline underline-offset-4">Open full size</a>
              </div>
              <img src={image.url} alt={image.title || "Image generated in Main Chat"} className="block h-auto max-h-[640px] w-full object-contain" />
            </article>
          ))}
          {imageGenerating && <div className="mx-auto flex w-full max-w-2xl items-center gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm"><Sparkles className="size-4 animate-pulse text-primary" /><span>Creating your image…</span></div>}
          {isBusy && <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground"><span>Working · {elapsed}</span></div>}
          {status === "submitted" && <BqLoader size={22} label="Understanding your request" />}
        </ConversationContent>
      </Conversation>

      <div id="chat-composer-container" className={`border-t border-transparent bg-transparent px-3 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 ${dictation.state !== "idle" ? "mx-auto w-full max-w-[420px]" : "w-full"}`}>
        <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { attachments.add(e.target.files); e.currentTarget.value = ""; }} />
        <input ref={photoInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { attachments.add(e.target.files); e.currentTarget.value = ""; }} />
        <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(e) => { attachments.add(e.target.files); e.currentTarget.value = ""; }} />
        <div className="rounded-[24px] border-2 border-neon/60 bg-background/90 p-1.5 shadow-[0_0_22px_-8px_rgba(59,130,246,0.48)] backdrop-blur-sm focus-within:border-neon focus-within:shadow-[0_0_26px_-6px_rgba(59,130,246,0.58)]">
          {dictation.state !== "idle" ? (
            <DictationBar
              state={dictation.state}
              level={dictation.level}
              seconds={dictation.seconds}
              language={dictation.language}
              onLanguageChange={dictation.setLanguage}
              onStop={dictation.stop}
              onTranscribe={() => dictation.finishAndTranscribe(false)}
              onSend={() => dictation.finishAndTranscribe(true)}
              onDiscard={dictation.cancel}
              onRetry={dictation.retry}
              errorMessage={dictationError}
            />
          ) : (
            <>
              {attachments.attachments.length > 0 && <div className="mb-2 flex flex-wrap gap-2 px-1">{attachments.attachments.map((item) => <div key={item.id} className="flex max-w-full items-center gap-2 rounded-xl border border-border/70 bg-muted/50 px-2 py-1.5 text-xs">{item.previewUrl ? <img src={item.previewUrl} alt="" className="size-8 rounded-md object-cover" /> : <File className="size-4 shrink-0" />}<span className="max-w-40 truncate">{item.name}</span><span className="text-muted-foreground">{item.status === "ready" ? "Ready" : item.status === "error" ? "Failed" : `${item.progress}%`}</span><button type="button" aria-label={`Remove ${item.name}`} onClick={() => attachments.remove(item.id)} className="rounded p-1 hover:bg-background"><Trash2 className="size-3.5" /></button></div>)}</div>}
              <PromptInput className="w-full" inputGroupClassName="!flex !flex-col !items-stretch !gap-1 !overflow-visible !rounded-none !border-0 !bg-transparent !shadow-none !ring-0" onSubmit={submit}>
                <div className="flex min-w-0 items-start gap-2">
                  <div className="flex w-9 shrink-0 flex-col items-center gap-1">
                    <Button type="button" variant="ghost" size="icon" aria-label="Start voice dictation" disabled={isBusy || imageGenerating} onClick={() => { setDictationError(null); void dictation.start(); }} className="size-8 rounded-full">
                      <Mic className="size-5" />
                    </Button>
                    <PlusAttachmentMenu onAction={handlePlusAction} disabled={isBusy || imageGenerating || attachments.uploading} />
                  </div>
                  <div className="relative min-w-0 flex-1">
                    <PromptInputTextarea
                      value={input}
                      onChange={(e) => {
                        if (!input.trim() && e.target.value === "/") { setModelPickerOpen(true); return; }
                        setInput(e.target.value);
                      }}
                      placeholder="Message BQ Sqwad AI…"
                      disabled={isBusy || imageGenerating}
                      className="min-h-10 max-h-36 min-w-0 w-full resize-none px-2 py-2 pr-10 text-base"
                    />
                    <Button type="button" variant="ghost" size="icon" onClick={() => setFeaturesOpen(true)} className="absolute right-1 top-1 size-7 rounded-full" aria-label="Open more AI features">
                      <Plus className="size-5" />
                    </Button>
                  </div>
                </div>
                <div className="mt-1 flex min-w-0 items-center gap-2 border-t border-border/40 pt-1">
                  <ChatComposerExtras
                    selectedModelKey={selectedModelKey}
                    onModelSelect={setSelectedModel}
                    onBuyCredits={() => navigate({ to: "/plans" as any })}
                    modelPickerOpen={modelPickerOpen}
                    onModelPickerOpenChange={setModelPickerOpen}
                    className="flex min-w-0 items-center gap-2"
                  />
                  <div className="flex-1" />
                  <PromptInputSubmit disabled={isBusy || imageGenerating || (!input.trim() && attachments.attachments.length === 0) || attachments.uploading || attachments.failed} className="size-8 shrink-0" />
                </div>
              </PromptInput>
            </>
          )}
        </div>
      </div>
      <FeatureMenu
        open={featuresOpen}
        onOpenChange={setFeaturesOpen}
        activeMode={activeMode}
        onSelectMode={setActiveMode}
      />
      <AddToProjectDialog
        chatId={chatId}
        open={projectDialogOpen}
        onClose={() => setProjectDialogOpen(false)}
      />
      <SecretChatSaveDialog
        open={secretOpen}
        chatId={chatId}
        title={conversationTitle}
        messages={messages}
        onOpenChange={setSecretOpen}
        onSaved={() => {
          setMessages([]);
          void navigate({ to: "/chat", search: { c: crypto.randomUUID() } });
        }}
      />
    </div>
  );
}
