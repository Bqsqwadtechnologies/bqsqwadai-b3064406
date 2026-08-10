import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { ChatWindow } from "@/components/chat/ChatWindow";
import { RequireAuth } from "@/components/RequireAuth";

export const Route = createFileRoute("/chat")({
  head: () => ({
    meta: [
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
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/chat" }],
  }),
  component: ChatPage,
});

function ChatPage() {
  return (
    <Layout bare>
      <RequireAuth>
        <h1 className="sr-only">Chat with BQ Sqwad AI</h1>
        <ChatWindow />
      </RequireAuth>
    </Layout>
  );
}
