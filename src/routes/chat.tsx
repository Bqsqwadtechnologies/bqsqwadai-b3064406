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

const IDLE_MS = 20 * 60 * 1000;
const ACTIVE_KEY = "bq_chat_active_id";
const ACTIVITY_KEY = "bq_chat_last_activity";

/**
 * Opening /chat without an explicit conversation id used to fall back to the
 * shared "default" conversation, which is why the app kept reopening a very old
 * chat. We now resume the last conversation only while it is still fresh
 * (inside the 20-minute idle window) and otherwise start a brand-new one.
 */
function resolveChatId(): string {
  try {
    const last = Number(localStorage.getItem(ACTIVITY_KEY) ?? 0);
    const active = localStorage.getItem(ACTIVE_KEY);
    if (active && last && Date.now() - last < IDLE_MS) return active;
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
