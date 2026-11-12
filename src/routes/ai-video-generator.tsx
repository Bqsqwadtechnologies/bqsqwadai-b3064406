import { createFileRoute, redirect } from "@tanstack/react-router";

/** Video generation has been retired. Main Chat remains the primary assistant workspace. */
export const Route = createFileRoute("/ai-video-generator")({
  beforeLoad: () => {
    throw redirect({ to: "/chat" });
  },
});
