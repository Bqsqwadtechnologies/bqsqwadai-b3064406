import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Layout } from "@/components/Layout";
import { ChatWindow } from "@/components/chat/ChatWindow";

export const Route = createFileRoute("/chat")({
  validateSearch: (search: Record<string, unknown>): { c?: string } =>
    typeof search.c === "string" && search.c.length > 0 ? { c: search.c } : {},
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "BQ Sqwad AI Chat — Intelligent AI Assistant" },
      {
        name: "description",
        content:
          "Chat with BQ Sqwad AI: study help, writing, coding, planning and translation in one premium assistant.",
      },
      { property: "og:title", content: "BQ Sqwad AI Chat — Intelligent AI Assistant" },
      { property: "og:description", content: "Start chatting with the AI that grows with you." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bqsqwadai.com/chat" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ChatPage,
});

const ACTIVE_KEY = "bq_chat_active_id";

/**
 * Opening /chat without an explicit conversation id resumes the last
 * conversation the user was in. There is no inactivity window any more: a chat
 * stays open until the user explicitly starts or switches to another one.
 */
function resolveChatId(): string {
  try {
    const active = localStorage.getItem(ACTIVE_KEY);
    if (active) return active;
  } catch {
    /* storage unavailable */
  }
  return crypto.randomUUID();
}


function ChatPage() {
  const { c } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [resolved, setResolved] = useState<string | null>(c ?? null);

  useEffect(() => {
    if (c) {
      setResolved(c);
      try {
        localStorage.setItem(ACTIVE_KEY, c);
      } catch {
        /* storage unavailable */
      }
      return;
    }
    const next = resolveChatId();
    setResolved(next);
    void navigate({ search: { c: next }, replace: true });
  }, [c, navigate]);

  return (
    <Layout bare>
      <h1 className="sr-only">Chat with BQ Sqwad AI</h1>
      {resolved ? <ChatWindow chatId={resolved} /> : null}
    </Layout>
  );
}
