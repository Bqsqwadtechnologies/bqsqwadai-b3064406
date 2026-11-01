import { useMemo, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import { promptSignIn } from "@/lib/sign-in-prompt";
import { useNavigate } from "@tanstack/react-router";
import { ChatComposerExtras, useSelectedModelKey } from "@/components/chat/ChatComposerExtras";
import type { PlusAction } from "@/components/chat/PlusAttachmentMenu";
import { PromptInput, PromptInputTextarea, PromptInputSubmit } from "@/components/ai-elements/prompt-input";
import { Conversation, ConversationContent, ConversationEmptyState } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { LogoMark } from "@/components/Logo";

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Sign in required");
  return current.getIdToken();
}

/**
 * Chat shell with model selector + plus menu (Prompt G).
 * Restored after an accidental empty-file commit; history/attachments can be
 * re-layered from the previous ChatWindow revision when needed.
 */
export function ChatWindow({ chatId }: { chatId: string }) {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [input, setInput] = useState("");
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
        }),
      }),
    [chatId, profile?.fullName, selectedModelKey],
  );

  const { messages, sendMessage, status } = useChat({ id: chatId, transport });
  const isBusy = status === "submitted" || status === "streaming";

  return (
    <div className="relative isolate flex h-dvh flex-col bg-background">
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <LogoMark className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">BQ Sqwad AI</p>
          <p className="truncate text-xs text-muted-foreground">Main chat</p>
        </div>
      </header>

      <Conversation className="flex-1">
        <ConversationContent className="space-y-4 p-4">
          {messages.length === 0 ? (
            <ConversationEmptyState
              title="Start a conversation"
              description="Choose a model under the box, then ask anything."
            />
          ) : (
            messages.map((m) => (
              <Message key={m.id} from={m.role}>
                <MessageContent>
                  <MessageResponse>
                    {(m.parts as any[] | undefined)
                      ?.filter((p) => p.type === "text")
                      .map((p) => p.text)
                      .join("") || (m as any).content || ""}
                  </MessageResponse>
                </MessageContent>
              </Message>
            ))
          )}
        </ConversationContent>
      </Conversation>

      <div id="chat-composer-container" className="border-t bg-background p-3">
        <ChatComposerExtras
          selectedModelKey={selectedModelKey}
          onModelSelect={setSelectedModel}
          onBuyCredits={() => navigate({ to: "/plans" as any })}
          onPlusAction={(_action: PlusAction) => {
            /* attachment tray can be reconnected without blocking chat */
          }}
        />
        <PromptInput
          className="mt-2"
          onSubmit={async () => {
            const text = input.trim();
            if (!text || isBusy) return;
            if (!user) {
              promptSignIn();
              return;
            }
            setInput("");
            await sendMessage({ text } as any);
          }}
        >
          <PromptInputTextarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Message BQ Sqwad AI…"
            disabled={isBusy}
          />
          <PromptInputSubmit disabled={isBusy || !input.trim()} />
        </PromptInput>
      </div>
    </div>
  );
}
