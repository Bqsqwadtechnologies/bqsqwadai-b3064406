import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Legacy path. There is exactly one canonical Privacy Policy, at
 * /privacy-policy — this route permanently forwards there so no stale
 * duplicate copy can exist.
 */
export const Route = createFileRoute("/privacy")({
  beforeLoad: () => {
    throw redirect({ to: "/privacy-policy", statusCode: 301 });
  },
});
