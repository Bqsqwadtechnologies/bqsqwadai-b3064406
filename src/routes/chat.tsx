import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { ChatWindow } from "@/components/chat/ChatWindow";
import { RequireAuth } from "@/components/RequireAuth";

export const Route = createFileRoute("/chat")({
  head: () => ({
    meta: [
      { title: "AI Chat — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Chat with BQ Sqwad AI: study help, writing, coding, planning and translation in one premium assistant.",
      },
      { property: "og:title", content: "AI Chat — BQ Sqwad AI" },
      { property: "og:description", content: "Start chatting with the AI that grows with you." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ChatPage,
});

function ChatPage() {
  return (
    <Layout>
      <RequireAuth>
        <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
          <h1 className="sr-only">Chat with BQ Sqwad AI</h1>
          <ChatWindow />
        </div>
      </RequireAuth>
    </Layout>
  );
}