import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/Logo";
import { formatAiAge, getAiBirthday } from "@/lib/ai-birthday";

const STORAGE_KEY = "bq-sqwad-ai-conversation";

const SUGGESTIONS = [
  "How old are you today?",
  "Plan my day in 5 steps",
  "Explain photosynthesis simply",
  "Translate 'good morning' to Japanese",
];

function loadMessages(): UIMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as UIMessage[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function ChatWindow() {
  const [initial] = useState<UIMessage[]>(() => loadMessages());
  const [sessionKey, setSessionKey] = useState(0);
  const [aiAge, setAiAge] = useState("");
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setAiAge(formatAiAge(getAiBirthday()));
  }, []);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: () => ({ aiAge }),
      }),
    [aiAge],
  );

  const { messages, sendMessage, status, setMessages } = useChat({
    id: `bq-chat-${sessionKey}`,
    messages: sessionKey === 0 ? initial : [],
    transport,
    onError: (error) => toast.error(error.message || "Something went wrong. Please try again."),
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
  }, [messages]);

  useEffect(() => {
    textareaRef.current?.focus();
  }, [sessionKey, status]);

  const isBusy = status === "submitted" || status === "streaming";

  const submit = useCallback(
    (text: string) => {
      const value = text.trim();
      if (!value || isBusy) return;
      setInput("");
      void sendMessage({ text: value });
      textareaRef.current?.focus();
    },
    [isBusy, sendMessage],
  );

  const newChat = () => {
    setMessages([]);
    if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY);
    setSessionKey((k) => k + 1);
  };

  return (
    <div className="panel flex h-[calc(100vh-11rem)] min-h-[520px] flex-col overflow-hidden p-0">
      <header className="flex items-center gap-3 border-b border-border/60 px-4 py-3">
        <LogoMark size="sm" />
        <div className="flex-1">
          <p className="text-sm font-semibold">BQ Sqwad AI</p>
          <p className="text-xs text-muted-foreground">
            {aiAge ? `Today I am ${aiAge}.` : "The AI that grows with you."}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={newChat} disabled={isBusy}>
          <RotateCcw className="mr-2 size-4" />
          New chat
        </Button>
      </header>

      <Conversation className="flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl">
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<LogoMark size="md" className="animate-float" />}
              title="Start chatting with your AI"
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
                  {message.parts.map((part, i) =>
                    part.type === "text" ? (
                      <MessageResponse key={i}>{part.text}</MessageResponse>
                    ) : null,
                  )}
                </MessageContent>
              </Message>
            ))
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

      <div className="border-t border-border/60 p-3">
        <PromptInput
          className="mx-auto w-full max-w-3xl"
          onSubmit={(_, event) => {
            event.preventDefault();
            submit(input);
          }}
        >
          <PromptInputTextarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Message BQ Sqwad AI..."
          />
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit status={status} disabled={!input.trim() && !isBusy} />
          </PromptInputFooter>
        </PromptInput>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          Voice, live camera and navigation are coming to chat soon.
        </p>
      </div>
    </div>
  );
}