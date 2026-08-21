import { createFileRoute } from "@tanstack/react-router";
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

function ChatPage() {
  const { c } = Route.useSearch();
  return (
    <Layout bare>
      <h1 className="sr-only">Chat with BQ Sqwad AI</h1>
      <ChatWindow chatId={c ?? "default"} />
    </Layout>
  );
}
