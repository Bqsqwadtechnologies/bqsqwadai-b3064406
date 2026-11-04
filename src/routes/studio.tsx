import { createFileRoute, redirect } from "@tanstack/react-router";

/** Image generation and editing now live in Main Chat. */
export const Route = createFileRoute("/studio")({
  beforeLoad: () => {
    throw redirect({ to: "/chat" });
  },
});
