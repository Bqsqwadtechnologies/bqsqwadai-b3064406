import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Mic,
  Menu,
  X,
  Plus,
  File,
  Trash2,
  Sparkles,
  Lock,
  FolderPlus,
  RotateCcw,
  Code2,
  Globe,
} from "lucide-react";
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
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputSubmit,
} from "@/components/ai-elements/prompt-input";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
  MessageToolbar,
} from "@/components/ai-elements/message";
import { LogoMark } from "@/components/Logo";
import { BqLoader } from "@/components/BqLoader";
import { GeneratedFileCard } from "@/components/chat/GeneratedFileCard";
import { GeneratedImage, toGeneratedImageState } from "@/components/chat/GeneratedImage";
import { AddToProjectDialog } from "@/components/chat/AddToProjectDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DictationBar } from "@/components/chat/DictationBar";
import { SecretChatSaveDialog } from "@/components/chat/SecretChatSaveDialog";
import { useDictation } from "@/hooks/use-dictation";
import { useComposerAttachments } from "@/hooks/use-composer-attachments";
import { useCredits } from "@/lib/credits-context";
import { CreditReloadBanner } from "@/components/CreditReloadBanner";
import {
  chatWorkspace,
  codeHandoffPrompt,
  hasProjectCode,
  saveHandoff,
} from "@/lib/codron-handoff";

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Sign in required");
  return current.getIdToken();
}

export function ChatWindow({ chatId }: { chatId: string }) {
  const { user, profile } = useAuth();
  const { openUpgrade, refresh, total: creditTotal } = useCredits();
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [dictationError, setDictationError] = useState<string | null>(null);
  const [clearedContent, setClearedContent] = useState<{ text: string; expiresAt: number } | null>(
    null,
  );
  const clearedTimerRef = useRef<NodeJS.Timeout | null>(null);

  const rememberClearedInput = useCallback((text: string) => {
    if (!text.trim()) return;
    if (clearedTimerRef.current) clearTimeout(clearedTimerRef.current);
    setClearedContent({ text, expiresAt: Date.now() + 10_000 });
    clearedTimerRef.current = setTimeout(() => {
      setClearedContent(null);
    }, 10_000);
  }, []);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<AiMode>("general");
  const [titleOverride, setTitleOverride] = useState<string | null>(null);
  const [secretOpen, setSecretOpen] = useState(false);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [historyActionChat, setHistoryActionChat] = useState<{ id: string; title: string } | null>(
    null,
  );
  const [historySecretTarget, setHistorySecretTarget] = useState<{
    id: string;
    title: string;
    messages: any[];
  } | null>(null);
  const [historyProjectTarget, setHistoryProjectTarget] = useState<string | null>(null);
  const [historyActionBusy, setHistoryActionBusy] = useState(false);
  const historyPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historyLongPressTriggered = useRef(false);
  const [showCodronHint, setShowCodronHint] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const attachments = useComposerAttachments();
  const { selectedModelKey, setSelectedModel } = useSelectedModelKey("bq-7-star");

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: async () => ({ Authorization: `Bearer ${await idToken()}` }),
        body: async () => ({
          chatId,
          userName: profile?.fullName ?? "",
          modelKey: selectedModelKey,
          mode: activeMode,
        }),
      }),
    [chatId, profile?.fullName, selectedModelKey, activeMode],
  );

  const { messages, sendMessage, status, setMessages, regenerate } = useChat({
    id: chatId,
    transport,
    onError: (error) => {
      const message =
        error instanceof Error ? error.message : "The AI request failed. Please try again.";
      const normalized = message.toLowerCase();
      const outOfCredits =
        (normalized.includes("insufficient") && normalized.includes("credit")) ||
        normalized.includes("insufficient_credits") ||
        normalized.includes("out of credits") ||
        normalized.includes("no credits remaining") ||
        normalized.includes("credit balance is too low") ||
        normalized.includes("credits_exhausted") ||
        (normalized.includes("402") && normalized.includes("credit"));
      void refresh();
      if (outOfCredits) {
        openUpgrade("You’re out of credits. Please buy credits to continue using BQ Sqwad AI.");
        toast.error("You’re out of credits. Open the credit store to continue.");
        return;
      }
      toast.error(message.slice(0, 240));
    },
    onData: (part: any) => {
      if (part?.type === "data-taskStarted") {
        setTaskPhase("Preparing response");
      } else if (part?.type === "data-phase" && typeof part.data?.label === "string") {
        setTaskPhase(part.data.label);
      } else if (part?.type === "data-creditSettled") {
        // Settlement is handled by the backend; refresh the shared balance only.
        // Per-reply billing receipts are intentionally not shown in Main Chat.
        void refresh();
      } else if (part?.type === "data-taskEnded") {
        setTaskPhase("Preparing response");
        void refresh();
      }
    },
  });
  const isBusy = status === "submitted" || status === "streaming";

  // Mirrors the live message list so conversation restore can tell an empty
  // chat from one that already has content, without re-running the effect.
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const [savedChats, setSavedChats] = useState<
    Array<{ id: string; title: string; updatedAt?: string }>
  >([]);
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
        const payload = (await listResponse.json().catch(() => ({}))) as {
          chats?: Array<{ id?: string; title?: string; updatedAt?: string }>;
        };
        if (!cancelled)
          setSavedChats(
            (payload.chats ?? [])
              .filter((chat) => typeof chat.id === "string")
              .map((chat) => ({
                id: chat.id!,
                title: chat.title || "New chat",
                updatedAt: chat.updatedAt,
              })),
          );
      }
      if (detailResponse.ok) {
        const payload = (await detailResponse.json().catch(() => ({}))) as {
          chat?: { messagesJson?: string; title?: string };
        };
        let restored: unknown = [];
        try {
          restored =
            typeof payload.chat?.messagesJson === "string"
              ? JSON.parse(payload.chat.messagesJson)
              : [];
        } catch {
          restored = [];
        }
        if (!cancelled && messagesRef.current.length === 0 && Array.isArray(restored)) {
          setMessages(restored as typeof messages);
          if (payload.chat?.title && payload.chat.title !== "New chat")
            setTitleOverride(payload.chat.title);
        }
      } else if (detailResponse.status !== 404 && !cancelled) {
        toast.error("Could not restore this conversation. Your saved history is still available.");
      }
    };
    void restore()
      .catch((error) => {
        if (!cancelled)
          toast.error(error instanceof Error ? error.message : "Could not load chat history.");
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chatId, user?.uid, setMessages]);
  const [taskPhase, setTaskPhase] = useState("Preparing response");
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

  const removeConversation = useCallback(
    async (startNew: boolean) => {
      if (!user) {
        promptSignIn();
        return;
      }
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
    },
    [chatId, navigate, setMessages, user],
  );
  const renameConversation = useCallback(
    async (nextTitle: string) => {
      if (!user) {
        promptSignIn();
        return;
      }
      try {
        const token = await idToken();
        const response = await fetch("/api/native/chats", {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ chatId, title: nextTitle }),
        });
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) throw new Error(body.error || "Could not rename this conversation.");
        setTitleOverride(nextTitle);
        toast.success("Conversation renamed.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not rename this conversation.");
      }
    },
    [chatId, user],
  );
  const appendTranscript = useCallback((text: string) => {
    setInput((current) =>
      [current.trim(), text.trim()].filter(Boolean).join(current.trim() ? " " : ""),
    );
    setDictationError(null);
  }, []);
  const sendTranscript = useCallback(
    async (text: string) => {
      if (!user) {
        promptSignIn();
        return;
      }
      const combined = [input.trim(), text.trim()].filter(Boolean).join(" ");
      if (!combined || isBusy || attachments.uploading || attachments.failed) return;
      setInput("");
      const files = attachments.readyParts().map((file) => ({
        type: "file" as const,
        url: file.url,
        mediaType: file.contentType,
        filename: file.name,
      }));
      await sendMessage({ text: combined, files } as any);
      attachments.clear();
    },
    [input, isBusy, sendMessage, user, attachments],
  );
  const dictation = useDictation({
    manual: false,
    autoTranscribe: true,
    onTranscribed: appendTranscript,
    onSend: sendTranscript,
    onError: setDictationError,
  });

  const submit = async () => {
    const text = input.trim();
    if ((!text && attachments.attachments.length === 0) || isBusy) return;
    if (!user) {
      promptSignIn();
      return;
    }
    if (attachments.uploading || attachments.failed) {
      toast.error("Wait for attachments to finish or remove the failed file.");
      return;
    }

    // Main Chat owns image generation. The normal chat pipeline invokes its
    // authenticated generate_image tool and persists the result in this chat.
    rememberClearedInput(text);
    setInput("");
    const files = attachments.readyParts().map((file) => ({
      type: "file" as const,
      url: file.url,
      mediaType: file.contentType,
      filename: file.name,
    }));
    // BQ-Codron: the message goes straight to the workspace, which starts working on it.
    if (selectedModelKey === "bq-codron" && text) {
      saveHandoff(text, { auto: true, chatId, workspaceId: chatWorkspace(chatId) });
      attachments.clear();
      void navigate({ to: "/codron" as any });
      return;
    }
    await sendMessage({ text, files } as any);
    attachments.clear();
  };

  const handlePlusAction = (action: PlusAction) => {
    if (action === "camera") cameraInputRef.current?.click();
    else if (action === "photos") photoInputRef.current?.click();
    else if (action === "files") fileInputRef.current?.click();
    else if (action === "connectors") void navigate({ to: "/connectors" as any });
    else if (action === "create_image")
      setInput((value) => `${value}${value ? "\\n" : ""}Create an image: `);
    else if (action === "create_file")
      setInput((value) => `${value}${value ? "\\n" : ""}Create a file: `);
  };

  return (
    <div className="relative isolate flex h-dvh flex-col bg-transparent">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border/60 px-1.5 sm:px-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={drawerOpen ? "Close navigation" : "Open navigation"}
          onClick={() => setDrawerOpen((open) => !open)}
          className="size-10 shrink-0 rounded-xl"
        >
          {drawerOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </Button>
        <LogoMark px={24} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">BQ Sqwad AI</p>
          <p className="truncate text-xs text-muted-foreground">Main chat</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="New chat"
          onClick={() => void navigate({ to: "/chat", search: { c: crypto.randomUUID() } })}
          className="size-10 shrink-0 rounded-xl"
        >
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
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-[min(19rem,86vw)] flex-col border-r border-border/70 bg-background/95 p-3 shadow-2xl backdrop-blur-2xl">
            <div className="flex h-11 items-center justify-between border-b border-border/60 px-1 pb-2">
              <div className="flex items-center gap-2">
                <LogoMark px={24} />
                <span className="text-sm font-semibold">BQ Sqwad AI</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close menu"
                onClick={() => setDrawerOpen(false)}
                className="size-9 rounded-lg"
              >
                <X className="size-5" />
              </Button>
            </div>
            <Button
              type="button"
              className="mt-3 h-11 w-full justify-start gap-2 rounded-xl"
              onClick={() => {
                setDrawerOpen(false);
                void navigate({ to: "/chat", search: { c: crypto.randomUUID() } });
              }}
            >
              <Plus className="size-4" /> New chat
            </Button>
            <nav className="mt-3 flex-1 space-y-1 overflow-y-auto text-sm">
              {[
                ["/chat", "Main chat"],
                ["/tasks", "My tasks"],
                ["/teams", "Teams"],
                ["/studio", "Workspace / Studio"],
                ["/organization", "Organization AI"],
                ["/secret-chats", "Secret Chats"],
                ["/connectors", "Connectors"],
                ["/credits", "Balance & Credits"],
                ["/settings", "Settings"],
                ["/profile", "Account"],
              ].map(([to, label]) => (
                <button
                  key={to}
                  type="button"
                  className="flex h-10 w-full items-center rounded-lg px-3 text-left text-foreground/90 transition hover:bg-muted"
                  onClick={() => {
                    setDrawerOpen(false);
                    void navigate({ to: to as any });
                  }}
                >
                  {label}
                </button>
              ))}
            </nav>
            <div className="mt-3 border-t border-border/60 pt-3">
              <div className="mb-2 flex items-center justify-between px-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Recent chats
                </span>
                {historyLoading && (
                  <span className="text-[10px] text-muted-foreground">Loading…</span>
                )}
              </div>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {savedChats.length === 0 && !historyLoading ? (
                  <p className="px-2 py-2 text-xs text-muted-foreground">
                    No saved conversations yet.
                  </p>
                ) : (
                  savedChats.map((chat) => (
                    <div
                      key={chat.id}
                      className="select-none"
                      onPointerDown={() => {
                        historyLongPressTriggered.current = false;
                        if (historyPressTimer.current) clearTimeout(historyPressTimer.current);
                        historyPressTimer.current = setTimeout(() => {
                          historyLongPressTriggered.current = true;
                          setHistoryActionChat({ id: chat.id, title: chat.title || "New chat" });
                        }, 550);
                      }}
                      onPointerUp={() => {
                        if (historyPressTimer.current) clearTimeout(historyPressTimer.current);
                        historyPressTimer.current = null;
                      }}
                      onPointerLeave={() => {
                        if (historyPressTimer.current) clearTimeout(historyPressTimer.current);
                        historyPressTimer.current = null;
                      }}
                      onPointerCancel={() => {
                        if (historyPressTimer.current) clearTimeout(historyPressTimer.current);
                        historyPressTimer.current = null;
                      }}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        if (historyPressTimer.current) clearTimeout(historyPressTimer.current);
                        historyLongPressTriggered.current = true;
                        setHistoryActionChat({ id: chat.id, title: chat.title || "New chat" });
                      }}
                    >
                      <button
                        key={chat.id}
                        type="button"
                        className={`flex min-h-10 w-full items-center justify-between gap-2 truncate rounded-lg px-2 py-2 text-left text-xs transition hover:bg-muted ${chat.id === chatId ? "bg-muted font-medium" : "text-foreground/80"}`}
                        onClick={() => {
                          if (historyLongPressTriggered.current) {
                            historyLongPressTriggered.current = false;
                            return;
                          }
                          setDrawerOpen(false);
                          void navigate({ to: "/chat", search: { c: chat.id } });
                        }}
                      >
                        <span className="min-w-0 truncate">{chat.title}</span>
                        <span className="shrink-0 text-[10px] text-muted-foreground/70">
                          Hold for actions
                        </span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
            <div className="border-t border-border/60 px-2 pt-3 text-xs text-muted-foreground">
              BQ Sqwad Technologies
            </div>
          </aside>
        </>
      )}

      {showCodronHint && (
        <p className="border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
          For more efficient code, try BQ-Codron.
          <button type="button" className="ml-2 underline" onClick={() => setShowCodronHint(false)}>
            Dismiss
          </button>
        </p>
      )}

      <Conversation className="flex-1">
        <ConversationContent className="space-y-4 p-4">
          <section
            className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-2xl px-4 py-5 text-center"
            aria-label="Explore AI features"
          >
            <LogoMark px={48} />
            <div className="space-y-1">
              <h2 className="text-base font-semibold tracking-tight">
                More AI features, at your fingertips
              </h2>
              <p className="text-xs text-muted-foreground">
                Explore the tools built into BQ Sqwad AI.
              </p>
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
            <ConversationEmptyState
              title="Start a conversation"
              description="Choose a model under the box, then ask anything."
            />
          ) : (
            messages.map((m) => {
              const text =
                (m.parts as any[] | undefined)
                  ?.filter((part) => part.type === "text")
                  .map((part) => part.text)
                  .join("") ||
                (m as any).content ||
                "";
              const isLatestAssistant =
                m.role === "assistant" &&
                m.id === [...messages].reverse().find((item) => item.role === "assistant")?.id;
              const isLiveAssistant = status === "streaming" && isLatestAssistant;
              return (
                <Message key={m.id} from={m.role}>
                  <MessageContent>
                    {text ? <MessageResponse>{text}</MessageResponse> : null}
                    {(m.parts as any[] | undefined)
                      ?.filter((part) => part.type === "file")
                      .map((part, index) => (
                        <GeneratedFileCard
                          key={String(part.url || part.filename || index)}
                          part={part}
                        />
                      ))}
                    {(m.parts as any[] | undefined)
                      ?.filter(
                        (part) =>
                          part?.type === "tool-generate_image" ||
                          (part?.type === "dynamic-tool" && part?.toolName === "generate_image"),
                      )
                      .map((part, index) => (
                        <GeneratedImage
                          key={String(part.toolCallId || part.id || index)}
                          {...toGeneratedImageState(part)}
                          messageId={m.id}
                          chatId={chatId}
                        />
                      ))}
                  </MessageContent>
                  {isLiveAssistant ? (
                    <BqLoader size={16} className="mb-1" label="BQ Sqwad AI is responding" />
                  ) : null}
                  {m.role === "assistant" && !isLiveAssistant && hasProjectCode(text) ? (
                    <div className="mb-1 flex flex-wrap gap-2">
                      {[false, true].map((publish) => (
                        <Button
                          key={String(publish)}
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 rounded-full text-xs"
                          disabled={isBusy}
                          onClick={() => {
                            // A22: hand the code to a BQ-Codron workspace (the chat's own one if linked).
                            const idx = messages.findIndex((x) => x.id === m.id);
                            const question = [...messages.slice(0, idx)]
                              .reverse()
                              .find((x) => x.role === "user");
                            const q =
                              (question?.parts as any[] | undefined)
                                ?.filter((part) => part.type === "text")
                                .map((part) => part.text)
                                .join("") ?? "";
                            saveHandoff(codeHandoffPrompt(text, { publish, question: q }), {
                              auto: true,
                              chatId,
                              workspaceId: chatWorkspace(chatId),
                            });
                            void navigate({ to: "/codron" as any });
                          }}
                        >
                          {publish ? (
                            <Globe className="size-3.5" />
                          ) : (
                            <Code2 className="size-3.5" />
                          )}
                          {publish ? "Publish" : "Open in BQ-Codron"}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                  {text.trim() && !isLiveAssistant ? (
                    <MessageToolbar
                      chatId={chatId}
                      messageId={m.id}
                      content={text}
                      role={m.role}
                      disabled={isBusy}
                      onRegenerate={
                        m.role === "assistant"
                          ? () => {
                              void regenerate();
                            }
                          : undefined
                      }
                    />
                  ) : null}
                </Message>
              );
            })
          )}
          {isBusy && status === "submitted" ? (
            <Message from="assistant">
              <MessageContent>
                <BqLoader size={18} label="BQ Sqwad AI is thinking" />
              </MessageContent>
            </Message>
          ) : null}
        </ConversationContent>
      </Conversation>

      {clearedContent && (
        <div className="mx-auto mb-2 flex max-w-lg items-center justify-between rounded-xl border border-white/15 bg-black/90 px-3 py-2 text-xs text-white shadow-lg backdrop-blur-md transition-all animate-in fade-in slide-in-from-bottom-2">
          <span className="truncate pr-2 text-silver">
            Cleared content:{" "}
            <span className="font-mono text-white/90">
              "{clearedContent.text.slice(0, 32)}
              {clearedContent.text.length > 32 ? "..." : ""}"
            </span>
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs font-semibold text-neon hover:bg-neon/15 hover:text-neon"
              onClick={() => {
                setInput(clearedContent.text);
                setClearedContent(null);
                if (clearedTimerRef.current) clearTimeout(clearedTimerRef.current);
                toast.success("Content restored.");
              }}
            >
              <RotateCcw className="mr-1 size-3" /> Restore (10s)
            </Button>
            <button
              type="button"
              className="text-silver hover:text-white"
              onClick={() => {
                setClearedContent(null);
                if (clearedTimerRef.current) clearTimeout(clearedTimerRef.current);
              }}
            >
              ✕
            </button>
          </div>
        </div>
      )}
      {selectedModelKey === "bq-codron" && (
        <div className="mx-auto mb-1 w-full max-w-3xl px-3">
          <div className="flex items-center gap-2 rounded-2xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
            <Code2 className="size-4 shrink-0 text-primary" />
            <span>
              BQ-Codron builds in your own workspace. Just describe what you want — your message
              goes straight there and work starts.
              {chatWorkspace(chatId)
                ? " This chat continues in its workspace."
                : " A new workspace is started for this chat."}
            </span>
          </div>
        </div>
      )}
      <div
        id="chat-composer-container"
        className={`border-t border-transparent bg-transparent px-3 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 ${dictation.state !== "idle" ? "mx-auto w-full max-w-[420px]" : "w-full"}`}
      >
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            attachments.add(e.target.files);
            e.currentTarget.value = "";
          }}
        />
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            attachments.add(e.target.files);
            e.currentTarget.value = "";
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            attachments.add(e.target.files);
            e.currentTarget.value = "";
          }}
        />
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
              {attachments.attachments.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2 px-1">
                  {attachments.attachments.map((item) => (
                    <div
                      key={item.id}
                      className="flex max-w-full items-center gap-2 rounded-xl border border-border/70 bg-muted/50 px-2 py-1.5 text-xs"
                    >
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt=""
                          className="size-8 rounded-md object-cover"
                        />
                      ) : (
                        <File className="size-4 shrink-0" />
                      )}
                      <span className="max-w-40 truncate">{item.name}</span>
                      <span className="text-muted-foreground">
                        {item.status === "ready"
                          ? "Ready"
                          : item.status === "error"
                            ? "Failed"
                            : `${item.progress}%`}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${item.name}`}
                        onClick={() => attachments.remove(item.id)}
                        className="rounded p-1 hover:bg-background"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {creditTotal !== null && creditTotal <= 0 && (
                <CreditReloadBanner totalCredits={creditTotal} className="mb-2" />
              )}
              <PromptInput
                className="w-full"
                inputGroupClassName="!flex !flex-col !items-stretch !gap-1 !overflow-visible !rounded-none !border-0 !bg-transparent !shadow-none !ring-0"
                onSubmit={submit}
              >
                <div className="flex min-w-0 items-start gap-2">
                  <div className="flex w-9 shrink-0 flex-col items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Start voice dictation"
                      disabled={isBusy}
                      onClick={() => {
                        setDictationError(null);
                        void dictation.start();
                      }}
                      className="size-8 rounded-full"
                    >
                      <Mic className="size-5" />
                    </Button>
                    <PlusAttachmentMenu
                      onAction={handlePlusAction}
                      disabled={isBusy || attachments.uploading}
                    />
                  </div>
                  <div className="relative min-w-0 flex-1">
                    <PromptInputTextarea
                      value={input}
                      onChange={(e) => {
                        if (!input.trim() && e.target.value === "/") {
                          setModelPickerOpen(true);
                          return;
                        }
                        setInput(e.target.value);
                      }}
                      placeholder="Message BQ Sqwad AI…"
                      className="min-h-10 max-h-36 min-w-0 w-full resize-none px-2 py-2 pr-10 text-base"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setFeaturesOpen(true)}
                      className="absolute right-1 top-1 size-7 rounded-full"
                      aria-label="Open more AI features"
                    >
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
                  <PromptInputSubmit
                    disabled={
                      isBusy ||
                      (!input.trim() && attachments.attachments.length === 0) ||
                      attachments.uploading ||
                      attachments.failed
                    }
                    className="size-8 shrink-0"
                  />
                </div>
              </PromptInput>
            </>
          )}
        </div>
      </div>
      <Dialog
        open={historyActionChat !== null}
        onOpenChange={(open) => !open && !historyActionBusy && setHistoryActionChat(null)}
      >
        <DialogContent className="max-w-sm rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle className="truncate">
              {historyActionChat?.title || "Chat actions"}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2.5 pt-2">
            <Button
              type="button"
              variant="destructive"
              className="h-11 w-full justify-start gap-2.5 rounded-xl"
              disabled={historyActionBusy}
              onClick={async () => {
                if (!historyActionChat) return;
                const target = historyActionChat;
                setHistoryActionBusy(true);
                try {
                  const token = await idToken();
                  const response = await fetch(
                    `/api/native/chats?chatId=${encodeURIComponent(target.id)}`,
                    {
                      method: "DELETE",
                      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
                    },
                  );
                  if (!response.ok) throw new Error("Could not delete this conversation.");
                  setSavedChats((current) => current.filter((chat) => chat.id !== target.id));
                  setHistoryActionChat(null);
                  toast.success("Conversation deleted.");
                  if (target.id === chatId) {
                    setMessages([]);
                    await navigate({ to: "/chat", search: { c: crypto.randomUUID() } });
                  }
                } catch (error) {
                  toast.error(
                    error instanceof Error ? error.message : "Could not delete this conversation.",
                  );
                } finally {
                  setHistoryActionBusy(false);
                }
              }}
            >
              <Trash2 className="size-4" /> Delete chat
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full justify-start gap-2.5 rounded-xl"
              disabled={historyActionBusy}
              onClick={async () => {
                if (!historyActionChat) return;
                const target = historyActionChat;
                setHistoryActionBusy(true);
                try {
                  const token = await idToken();
                  const response = await fetch(
                    `/api/native/chats?chatId=${encodeURIComponent(target.id)}`,
                    {
                      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
                    },
                  );
                  const data = (await response.json().catch(() => ({}))) as {
                    chat?: { title?: string; messagesJson?: string };
                    error?: string;
                  };
                  if (!response.ok)
                    throw new Error(data.error || "Could not load the saved conversation.");
                  const parsed = JSON.parse(data.chat?.messagesJson || "[]");
                  if (!Array.isArray(parsed) || parsed.length === 0)
                    throw new Error("This conversation has no messages to encrypt.");
                  setHistorySecretTarget({
                    id: target.id,
                    title: data.chat?.title || target.title,
                    messages: parsed,
                  });
                  setHistoryActionChat(null);
                } catch (error) {
                  toast.error(
                    error instanceof Error ? error.message : "Could not prepare the secret chat.",
                  );
                } finally {
                  setHistoryActionBusy(false);
                }
              }}
            >
              <Lock className="size-4" /> Encrypt chat (Secret Chat)
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="h-11 w-full justify-start gap-2.5 rounded-xl"
              disabled={historyActionBusy}
              onClick={() => {
                if (!historyActionChat) return;
                setHistoryProjectTarget(historyActionChat.id);
                setHistoryActionChat(null);
              }}
            >
              <FolderPlus className="size-4" /> Add to project
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {historyProjectTarget && (
        <AddToProjectDialog
          chatId={historyProjectTarget}
          open={historyProjectTarget !== null}
          onClose={() => setHistoryProjectTarget(null)}
        />
      )}
      {historySecretTarget && (
        <SecretChatSaveDialog
          open={historySecretTarget !== null}
          chatId={historySecretTarget.id}
          title={historySecretTarget.title}
          messages={historySecretTarget.messages}
          onOpenChange={(open) => !open && setHistorySecretTarget(null)}
          onSaved={() => {
            setSavedChats((current) =>
              current.filter((chat) => chat.id !== historySecretTarget.id),
            );
            if (historySecretTarget.id === chatId) {
              setMessages([]);
              void navigate({ to: "/chat", search: { c: crypto.randomUUID() } });
            }
            setHistorySecretTarget(null);
          }}
        />
      )}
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
