import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Animation Studio is removed from the product (website and app) until a
 * working provider is configured. Every /animation URL, including
 * /animation/official, goes back to Main Chat. Server code stays dormant.
 * See BQ_CODRON_CONTINUATION.md section 7.3.
 */
export const Route = createFileRoute("/animation")({
  beforeLoad: () => {
    throw redirect({ to: "/chat" });
  },
});
